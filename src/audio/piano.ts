import { useEffect, useState } from 'preact/hooks'

const FIRST = 30
const LAST = 99
const KEEP_SECONDS = 5 // enough for any note we play, and keeps phone memory low

export interface NoteEvent {
  midi: number
  /** Seconds after the phrase starts. */
  at: number
  dur: number
}

interface Voice {
  src: AudioBufferSourceNode
  gain: GainNode
}

class Piano {
  progress = 0
  error = false
  private ctx: AudioContext | null = null
  private out: AudioNode | null = null
  private samples = new Map<number, AudioBuffer>()
  private voices = new Set<Voice>()
  private timers = new Set<number>()
  private loading: Promise<void> | null = null
  private listeners = new Set<() => void>()

  get ready() {
    return this.progress === 1
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  private emit() {
    this.listeners.forEach((l) => l())
  }

  private context(): AudioContext {
    if (!this.ctx) {
      // Without this, the iPhone silent switch mutes the piano.
      const session = (navigator as { audioSession?: { type: string } }).audioSession
      if (session) session.type = 'playback'
      this.ctx = new AudioContext({ latencyHint: 'interactive' })
      const comp = this.ctx.createDynamicsCompressor()
      comp.threshold.value = -14
      comp.ratio.value = 4
      const master = this.ctx.createGain()
      master.gain.value = 1.4
      master.connect(comp)
      comp.connect(this.ctx.destination)
      this.out = master
    }
    return this.ctx
  }

  load(): Promise<void> {
    this.loading ??= this.loadAll().catch((e) => {
      console.error('Piano samples failed to load', e)
      this.loading = null
      this.error = true
      this.emit()
    })
    return this.loading
  }

  private async loadAll() {
    this.error = false
    this.emit()
    const ctx = this.context()
    const all: number[] = []
    for (let m = FIRST; m <= LAST; m += 3) all.push(m)
    const queue = all.filter((m) => !this.samples.has(m))
    const worker = async () => {
      for (let m = queue.shift(); m !== undefined; m = queue.shift()) {
        const res = await fetch(`${import.meta.env.BASE_URL}samples/${m}.mp3`)
        if (!res.ok) throw new Error(`Sample ${m}: HTTP ${res.status}`)
        this.samples.set(m, this.trim(ctx, await ctx.decodeAudioData(await res.arrayBuffer())))
        this.progress = this.samples.size / all.length
        this.emit()
      }
    }
    await Promise.all([worker(), worker(), worker()])
  }

  /** Cut leading silence so notes land together, and drop the long tail. */
  private trim(ctx: AudioContext, buf: AudioBuffer): AudioBuffer {
    const d = buf.getChannelData(0)
    let peak = 0
    for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]))
    let start = 0
    while (start < d.length && Math.abs(d[start]) < peak * 0.02) start++
    start = Math.max(0, start - Math.round(buf.sampleRate * 0.003))
    const len = Math.min(d.length - start, Math.round(KEEP_SECONDS * buf.sampleRate))
    const out = ctx.createBuffer(buf.numberOfChannels, len, buf.sampleRate)
    for (let c = 0; c < buf.numberOfChannels; c++) {
      out.copyToChannel(buf.getChannelData(c).subarray(start, start + len), c)
    }
    return out
  }

  /** True while anything can still be heard, so the mic can ignore the piano. */
  get sounding() {
    if (this.voices.size > 0) this.lastSound = performance.now()
    return performance.now() - this.lastSound < 250
  }
  private lastSound = -Infinity

  /** For the microphone: the shared context, awake, and somewhere silent to send it. */
  async shared(): Promise<{ ctx: AudioContext; out: AudioNode }> {
    const ctx = await this.wake()
    return { ctx, out: this.out! }
  }

  /** Must be called from a tap or key press the first time, or browsers stay silent. */
  private async wake(): Promise<AudioContext> {
    const ctx = this.context()
    if (ctx.state !== 'running') {
      await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 1000))])
    }
    return ctx
  }

  private start(ctx: AudioContext, midi: number, when: number, dur: number): Voice | null {
    const base = Math.min(LAST, Math.max(FIRST, FIRST + 3 * Math.round((midi - FIRST) / 3)))
    const buffer = this.samples.get(base)
    if (!buffer || !this.out) return null
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = 2 ** ((midi - base) / 12)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(1, when)
    gain.gain.setValueAtTime(1, when + dur)
    gain.gain.setTargetAtTime(0, when + dur, 0.12)
    src.connect(gain).connect(this.out)
    src.start(when)
    src.stop(when + dur + 0.8)
    const voice = { src, gain }
    this.voices.add(voice)
    src.onended = () => {
      this.voices.delete(voice)
      gain.disconnect()
    }
    return voice
  }

  private phrase = 0

  /** Play a phrase, replacing whatever is sounding. */
  async play(events: NoteEvent[], onNote?: (midi: number) => void) {
    this.stop()
    const id = this.phrase
    const ctx = await this.wake()
    if (id !== this.phrase) return // something newer started while waking up
    const t0 = ctx.currentTime + 0.06
    for (const e of events) {
      this.start(ctx, e.midi, t0 + e.at, e.dur)
      const timer = window.setTimeout(() => {
        this.timers.delete(timer)
        onNote?.(e.midi)
      }, (0.06 + e.at) * 1000)
      this.timers.add(timer)
    }
    window.dispatchEvent(new CustomEvent('piano:phrase', { detail: events }))
  }

  /** One key pressed by the user. Call the result to release it. */
  press(midi: number): () => void {
    let voice: Voice | null = null
    let released = false
    const t0 = performance.now()
    void this.wake().then((ctx) => {
      if (released && performance.now() - t0 > 300) return
      voice = this.start(ctx, midi, ctx.currentTime, released ? 0.3 : 4)
    })
    return () => {
      released = true
      if (voice) this.fade(voice, 0.1)
    }
  }

  private fade(v: Voice, tau: number) {
    if (!this.ctx) return
    const now = this.ctx.currentTime
    const level = v.gain.gain.value
    v.gain.gain.cancelScheduledValues(now)
    v.gain.gain.setValueAtTime(level, now)
    v.gain.gain.setTargetAtTime(0, now, tau)
    v.src.stop(now + tau * 6)
  }

  stop() {
    this.phrase++
    this.timers.forEach((t) => clearTimeout(t))
    this.timers.clear()
    if (this.voices.size) this.lastSound = performance.now()
    this.voices.forEach((v) => this.fade(v, 0.03))
    this.voices.clear()
  }
}

export const piano = new Piano()

export function usePiano() {
  const [, tick] = useState(0)
  useEffect(() => piano.subscribe(() => tick((n) => n + 1)), [])
  return piano
}
