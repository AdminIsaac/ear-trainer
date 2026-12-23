import { useEffect, useState } from 'preact/hooks'
import { detectPitch, windowSize } from './pitch'
import { piano } from './piano'

export type MicState = 'off' | 'asking' | 'on' | 'denied' | 'missing' | 'insecure' | 'failed'

const EVERY_MS = 25

class Mic {
  state: MicState = 'off'
  private stream: MediaStream | null = null
  private nodes: AudioNode[] = []
  private timer = 0
  private attempt = 0
  private listeners = new Set<() => void>()
  /** Called about 40 times a second with the note heard, or null. */
  onPitch: ((t: number, midi: number | null) => void) | null = null

  subscribe(fn: () => void) {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  private set(state: MicState) {
    this.state = state
    this.listeners.forEach((l) => l())
  }

  /** Resolves true once listening. Call from a tap. */
  async start(): Promise<boolean> {
    if (this.state === 'on') return true
    const id = ++this.attempt
    if (!navigator.mediaDevices?.getUserMedia) {
      this.set(window.isSecureContext ? 'missing' : 'insecure')
      return false
    }
    this.set('asking')
    this.route('play-and-record')
    void piano.shared() // wake the sound while we are still inside the tap
    try {
      // The clean-up meant for calls bends and mutes sung notes, so ask for the raw sound.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      })
      if (id !== this.attempt) {
        stream.getTracks().forEach((t) => t.stop())
        return false
      }
      this.stream = stream
      const { ctx, out } = await piano.shared()
      if (id !== this.attempt) return false // stop() has already released the stream
      const src = ctx.createMediaStreamSource(stream)
      const tap = ctx.createAnalyser()
      tap.fftSize = windowSize(ctx.sampleRate)
      // Some browsers only run nodes that lead to the speakers, so send silence there.
      const mute = ctx.createGain()
      mute.gain.value = 0
      src.connect(tap).connect(mute).connect(out)
      this.nodes = [src, tap, mute]
      const data = new Float32Array(tap.fftSize)
      this.timer = window.setInterval(() => {
        if (!this.onPitch) return
        let midi: number | null = null
        if (!piano.sounding) {
          tap.getFloatTimeDomainData(data)
          midi = detectPitch(data, ctx.sampleRate)
        }
        this.onPitch(performance.now(), midi)
      }, EVERY_MS)
      stream.getAudioTracks()[0].onended = () => {
        if (this.stream === stream) this.stop('failed')
      }
      this.set('on')
      return true
    } catch (e) {
      if (id !== this.attempt) return false
      const name = (e as DOMException)?.name
      console.warn('Microphone unavailable', e)
      this.stop(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' ? 'missing' : 'failed')
      return false
    }
  }

  stop(state: MicState = 'off') {
    this.attempt++
    clearInterval(this.timer)
    this.nodes.forEach((n) => n.disconnect())
    this.nodes = []
    const stream = this.stream
    this.stream = null
    stream?.getTracks().forEach((t) => t.stop())
    this.route('playback')
    if (this.state !== state) this.set(state)
  }

  /** iPhones need telling when we switch between playing only and also listening. */
  private route(type: 'playback' | 'play-and-record') {
    const session = (navigator as { audioSession?: { type: string } }).audioSession
    if (session) session.type = type
  }
}

export const mic = new Mic()

export function useMic() {
  const [, tick] = useState(0)
  useEffect(() => mic.subscribe(() => tick((n) => n + 1)), [])
  return mic
}
