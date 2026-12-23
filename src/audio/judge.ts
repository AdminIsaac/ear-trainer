/** Decides, reading by reading, whether a held note is the one asked for. */

export type Hint = 'flat' | 'sharp' | 'start' | 'direction' | 'different' | null

export interface Verdict {
  ok: boolean
  /** The settled note, as a fractional MIDI number. */
  midi: number
  /** Distance from the target in cents, ignoring octaves. */
  cents: number
}

export interface Reading {
  /** Smoothed note being sung, or null when silent. */
  midi: number | null
  /** 0 to 1: how much of the hold is done. */
  progress: number
  hint: Hint
  done: Verdict | null
}

export interface JudgeOptions {
  target: number
  /** The starting note. Humming it to find your place is never marked wrong. */
  start: number | null
  toleranceCents: number
  holdMs: number
  /** Set when the singer has already sung the first note, so direction can be checked. */
  from?: { midi: number; dir: 'asc' | 'desc' }
  /** Keep listening through wrong notes instead of ending on them. */
  patient?: boolean
}

const SMOOTH_MS = 250
const GAP_MS = 200
const HINT_AFTER_MS = 400
const WRONG_EXTRA_MS = 600 // hunting for a note should not count as an answer

/** Signed distance in semitones to the nearest octave of `target`: -6 to 6. */
export const offBy = (midi: number, target: number) => {
  const d = (((midi - target) % 12) + 12) % 12
  return d > 6 ? d - 12 : d
}

export class Judge {
  private recent: { t: number; midi: number }[] = []
  private anchor = 0
  private steadySince: number | null = null
  private goodSince: number | null = null

  constructor(private o: JudgeOptions) {}

  feed(t: number, midi: number | null): Reading {
    if (midi !== null) this.recent.push({ t, midi })
    const newest = this.recent.at(-1)
    if (!newest || t - newest.t > GAP_MS) {
      this.recent = []
      this.steadySince = this.goodSince = null
      return { midi: null, progress: 0, hint: null, done: null }
    }
    t = newest.t // a hold is only as long as what was actually heard
    this.recent = this.recent.filter((r) => newest.t - r.t <= SMOOTH_MS)
    const sorted = this.recent.map((r) => r.midi).sort((a, b) => a - b)
    const note = sorted[sorted.length >> 1]

    if (this.steadySince === null || Math.abs(note - this.anchor) > 0.6) {
      this.anchor = note
      this.steadySince = t
      this.goodSince = null
    }
    const steady = t - this.steadySince
    const say = (hint: Hint, progress = 0): Reading => ({ midi: note, progress, hint: steady >= HINT_AFTER_MS ? hint : null, done: null })

    const { target, start, toleranceCents, holdMs, from, patient } = this.o
    const cents = offBy(note, target) * 100
    if (Math.abs(cents) < 50) {
      if (from && (from.dir === 'asc' ? note - from.midi < 0.5 : from.midi - note < 0.5)) {
        this.goodSince = null
        return say('direction')
      }
      if (Math.abs(cents) > toleranceCents) {
        this.goodSince = null
        return say(cents < 0 ? 'flat' : 'sharp')
      }
      this.goodSince ??= t
      const progress = Math.min(1, (t - this.goodSince) / holdMs)
      return { midi: note, progress, hint: null, done: progress === 1 ? { ok: true, midi: note, cents } : null }
    }
    this.goodSince = null
    if (start !== null && Math.abs(offBy(note, start)) < 0.5) return say('start')
    if (patient) return say('different')
    const progress = Math.min(1, steady / (holdMs + WRONG_EXTRA_MS))
    return { midi: note, progress, hint: null, done: progress === 1 ? { ok: false, midi: note, cents } : null }
  }
}

/** Which interval (in semitones, 1 to 11) a wrong note made, ignoring octaves. */
export function sungInterval(midi: number, start: number, dir: 'asc' | 'desc', targetSemis: number): number {
  const sign = dir === 'desc' ? -1 : 1
  const exact = ((((midi - start) * sign) % 12) + 12) % 12
  let best = -1
  for (let s = 1; s <= 11; s++) {
    if (s === targetSemis) continue
    if (best < 0 || Math.abs(s - exact) < Math.abs(best - exact)) best = s
  }
  return best
}
