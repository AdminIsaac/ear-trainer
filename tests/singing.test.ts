import { describe, expect, it } from 'vitest'
import { detectPitch, hzToMidi, windowSize } from '../src/audio/pitch'
import { Judge, offBy, sungInterval, type JudgeOptions, type Reading } from '../src/audio/judge'

/** A rough voice: harmonics shaped by vowel formants, optional vibrato and breath. */
function voice(hz: number, rate: number, o: { noise?: number; level?: number; weakFundamental?: boolean } = {}) {
  const n = windowSize(rate)
  const out = new Float32Array(n)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
  for (let h = 1; h * hz < 5000; h++) {
    const f = h * hz
    let a = 1 / h + 1.2 * Math.exp(-(((f - 700) / 200) ** 2)) + 0.8 * Math.exp(-(((f - 1200) / 250) ** 2))
    if (h === 1 && o.weakFundamental) a *= 0.1
    for (let i = 0; i < n; i++) out[i] += a * Math.sin((2 * Math.PI * f * i) / rate + h)
  }
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  for (let i = 0; i < n; i++) out[i] = (out[i] / peak) * (o.level ?? 0.2) + rnd() * (o.noise ?? 0)
  return out
}

describe('pitch detection', () => {
  for (const rate of [44100, 48000, 96000])
    it(`is within 5 cents from bass to soprano at ${rate} Hz`, () => {
      for (let m = 38; m <= 84; m++) for (const detune of [0, 0.3]) {
        const hz = 440 * 2 ** ((m + detune - 69) / 12)
        const got = detectPitch(voice(hz, rate), rate)
        expect(got, `note ${m}`).not.toBeNull()
        expect(Math.abs(got! - hzToMidi(hz)) * 100, `note ${m}`).toBeLessThan(5)
      }
    })
  it('copes with quiet, breathy and thin voices', () => {
    for (const o of [{ level: 0.02 }, { noise: 0.02 }, { weakFundamental: true }])
      for (const hz of [98, 196, 330, 523]) {
        const got = detectPitch(voice(hz, 48000, o), 48000)
        expect(Math.abs(got! - hzToMidi(hz)) * 100, JSON.stringify({ o, hz })).toBeLessThan(15)
      }
  })
  it('hears nothing in silence or noise', () => {
    expect(detectPitch(new Float32Array(4096), 48000)).toBeNull()
    expect(detectPitch(voice(1, 48000, { level: 0, noise: 0.2 }), 48000)).toBeNull()
  })
})

describe('judging a sung note', () => {
  const base: JudgeOptions = { target: 67, start: 60, toleranceCents: 40, holdMs: 600 }
  /** Sing a list of [note or null, ms] pieces, 25 ms per reading. */
  const sing = (o: Partial<JudgeOptions>, pieces: [number | null | ((t: number) => number), number][]) => {
    const j = new Judge({ ...base, ...o })
    let t = 0
    let r: Reading = { midi: null, progress: 0, hint: null, done: null }
    for (const [note, ms] of pieces) for (const end = t + ms; t < end; t += 25) {
      r = j.feed(t, typeof note === 'function' ? note(t) : note)
      if (r.done) return { ...r, t }
    }
    return { ...r, t }
  }

  it('measures distance ignoring octaves', () => {
    expect(offBy(55, 67)).toBe(0)
    expect(offBy(66.8, 55)).toBeCloseTo(-0.2)
  })
  it('accepts the right note in any octave', () => {
    for (const oct of [-24, -12, 0, 12]) expect(sing({}, [[67 + oct, 1000]]).done?.ok).toBe(true)
  })
  it('needs the full hold', () => {
    expect(sing({}, [[67, 500], [null, 400], [67, 500]]).done).toBeNull()
    expect(sing({}, [[67, 300], [null, 100], [67, 500]]).done?.ok).toBe(true)
  })
  it('coaches when close, using the chosen tolerance', () => {
    expect(sing({ toleranceCents: 20 }, [[66.7, 3000]])).toMatchObject({ done: null, hint: 'flat' })
    expect(sing({ toleranceCents: 20 }, [[67.3, 3000]])).toMatchObject({ done: null, hint: 'sharp' })
    expect(sing({ toleranceCents: 40 }, [[67.3, 3000]]).done?.ok).toBe(true)
  })
  it('marks a different held note wrong, but only after longer', () => {
    expect(sing({}, [[65, 1000]]).done).toBeNull()
    expect(sing({}, [[65, 2000]]).done).toMatchObject({ ok: false, midi: 65 })
  })
  it('lets you hum the starting note, slide and hunt', () => {
    expect(sing({}, [[48, 4000]])).toMatchObject({ done: null, hint: 'start' })
    expect(sing({}, [[60, 1500], [(t) => 60 + ((t - 1500) / 800) * 7, 800], [67, 1000]]).done?.ok).toBe(true)
  })
  it('accepts vibrato', () => {
    expect(sing({}, [[(t) => 67 + 0.5 * Math.sin((t / 1000) * 2 * Math.PI * 5.5), 1500]]).done?.ok).toBe(true)
  })
  it('checks direction once the first note is known', () => {
    const from = { midi: 48, dir: 'asc' as const }
    expect(sing({ from }, [[43, 3000]])).toMatchObject({ done: null, hint: 'direction' })
    expect(sing({ from }, [[55, 1000]]).done?.ok).toBe(true)
    // An octave must really move.
    expect(sing({ target: 72, start: null, from }, [[48, 3000]])).toMatchObject({ done: null, hint: 'direction' })
    expect(sing({ target: 72, start: null, from }, [[60, 1000]]).done?.ok).toBe(true)
  })
  it('names the interval a wrong note made', () => {
    expect(sungInterval(65, 60, 'asc', 7)).toBe(5)
    expect(sungInterval(41, 60, 'asc', 7)).toBe(5)
    expect(sungInterval(55, 60, 'desc', 4)).toBe(5)
    expect(sungInterval(60.6, 60, 'asc', 2)).toBe(1)
    for (let m = 48; m < 72; m += 0.1) for (let t = 1; t <= 12; t++) {
      const s = sungInterval(m, 60, 'desc', t)
      expect(s).not.toBe(t)
      expect(s).toBeGreaterThanOrEqual(1)
      expect(s).toBeLessThanOrEqual(11)
    }
  })
  it('waits patiently for the first note', () => {
    expect(sing({ target: 60, start: null, patient: true }, [[62, 5000]])).toMatchObject({ done: null, hint: 'different' })
  })
})
