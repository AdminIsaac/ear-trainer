import { expect, test, type Page } from '@playwright/test'

export type Win = Window & {
  phrases: { midi: number; at: number }[][]
  tap?: AnalyserNode
  /** Make the pretend singer hold a note, or stop. */
  sing: (midi: number | null) => void
}
const IDS: Record<number, string> = { 1: 'm2', 2: 'M2', 3: 'm3', 4: 'M3', 5: 'P4', 6: 'TT', 7: 'P5', 8: 'm6', 9: 'M6', 10: 'm7', 11: 'M7', 12: 'P8' }

export async function setup(page: Page, singer = false) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('close', () => expect(errors).toEqual([]))
  await page.addInitScript((singer) => {
    const w = window as unknown as Win
    w.phrases = []
    addEventListener('piano:phrase', (e) => w.phrases.push((e as CustomEvent).detail))
    const media = (get: () => Promise<any>) =>
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: get } })

    if (!('AudioContext' in window)) {
      // Playwright's WebKit on Windows has no Web Audio. A silent stand-in lets the
      // rest of the app be tested there; real Safari sound needs a real device.
      let hz = 0
      w.sing = (m) => (hz = m === null ? 0 : 440 * 2 ** ((m - 69) / 12))
      const param = () => ({ value: 1, setValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} })
      const node = () => {
        const n: any = { gain: param(), threshold: param(), ratio: param(), playbackRate: param(), connect: (n: unknown) => n, disconnect() {}, start() {}, stop: (t: number) => setTimeout(() => n.onended?.(), Math.max(0, t * 1000 - performance.now())) }
        n.getFloatTimeDomainData = (d: Float32Array) => { for (let i = 0; i < d.length; i++) d[i] = hz ? 0.2 * Math.sin((2 * Math.PI * hz * i) / 48000) : 0 }
        return n
      }
      const buffer = (c: number, n: number, r: number) => ({ numberOfChannels: c, length: n, sampleRate: r, getChannelData: () => new Float32Array(n).fill(0.5), copyToChannel() {} })
      ;(window as any).AudioContext = class {
        state = 'running'
        sampleRate = 48000
        destination = {}
        get currentTime() { return performance.now() / 1000 }
        resume = async () => {}
        createDynamicsCompressor = node
        createGain = node
        createBufferSource = node
        createAnalyser = node
        createMediaStreamSource = node
        createBuffer = buffer
        decodeAudioData = async () => buffer(1, 1000, 48000)
      }
      if (singer) {
        const track = { stop() {} }
        media(async () => ({ getTracks: () => [track], getAudioTracks: () => [track] }))
      }
      return
    }
    // Listen in on what really reaches the speakers.
    const connect = AudioNode.prototype.connect as any
    AudioNode.prototype.connect = function (this: AudioNode, ...args: any[]) {
      if (args[0] instanceof AudioDestinationNode && !(this.context as any).isSinger) {
        w.tap = this.context.createAnalyser()
        w.tap.fftSize = 8192
        connect.call(this, w.tap)
      }
      return connect.apply(this, args)
    } as any
    if (!singer) return
    // A synthetic voice on a real MediaStream, so everything after getUserMedia is the real thing.
    let osc: OscillatorNode
    let level: GainNode
    w.sing = (m) => {
      const t = osc.context.currentTime
      if (m !== null) osc.frequency.setTargetAtTime(440 * 2 ** ((m - 69) / 12), t, 0.02)
      level.gain.setTargetAtTime(m === null ? 0 : 0.25, t, 0.02)
    }
    media(async () => {
      const ctx = new AudioContext()
      osc = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 200 })
      const vibrato = new OscillatorNode(ctx, { frequency: 5.5 })
      const depth = new GainNode(ctx, { gain: 25 }) // cents either side
      vibrato.connect(depth).connect(osc.detune)
      const mouth = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1200 })
      level = new GainNode(ctx, { gain: 0 })
      const out = new MediaStreamAudioDestinationNode(ctx)
      osc.connect(mouth).connect(level).connect(out)
      osc.start()
      vibrato.start()
      return out.stream
    })
  }, singer)
}

export const press = (page: Page, sel: string) =>
  test.info().project.use.hasTouch ? page.locator(sel).tap() : page.locator(sel).click()

export const heard = async (page: Page) => {
  const p = await page.evaluate(() => (window as unknown as Win).phrases.at(-1)!)
  return { id: p.length > 1 ? IDS[Math.abs(p[1].midi - p[0].midi)] : '', notes: p }
}
export const phraseCount = (page: Page) => page.evaluate(() => (window as unknown as Win).phrases.length)

export const begin = async (page: Page, route: string) => {
  await page.goto(`/#/practice/${route}`)
  await expect(page.locator('.primary')).toHaveText('Start', { timeout: 20_000 })
  await press(page, '.primary')
  await expect.poll(() => phraseCount(page)).toBe(1)
}
