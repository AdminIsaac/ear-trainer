/** Finds the pitch of a sung note with the YIN method. */

export const LOWEST_HZ = 65
export const HIGHEST_HZ = 1100
const THRESHOLD = 0.15
const QUIET = 0.003

export const hzToMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440)

/** Samples to read for one estimate at this sample rate (a power of two). */
export const windowSize = (rate: number) => (rate > 50_000 ? 8192 : 4096)

/** Returns a fractional MIDI note, or null for silence, breath or noise. */
export function detectPitch(input: Float32Array, rate: number): number | null {
  // Voices need far less than the full sample rate, so work on about 24 kHz.
  const step = Math.max(1, Math.round(rate / 24_000))
  const n = Math.floor(input.length / step)
  const x = new Float32Array(n)
  let mean = 0
  for (let i = 0; i < n; i++) {
    let s = 0
    for (let j = 0; j < step; j++) s += input[i * step + j]
    x[i] = s / step
    mean += x[i]
  }
  mean /= n
  let power = 0
  for (let i = 0; i < n; i++) {
    x[i] -= mean
    power += x[i] * x[i]
  }
  if (Math.sqrt(power / n) < QUIET) return null

  const r = rate / step
  const maxLag = Math.min(Math.ceil(r / LOWEST_HZ), n >> 1)
  const minLag = Math.max(2, Math.floor(r / HIGHEST_HZ))
  const w = n - maxLag - 1
  const d = new Float32Array(maxLag + 2)
  d[0] = 1
  let sum = 0
  for (let lag = 1; lag <= maxLag + 1; lag++) {
    let s = 0
    for (let i = 0; i < w; i++) {
      const v = x[i] - x[i + lag]
      s += v * v
    }
    sum += s
    d[lag] = sum > 0 ? (s * lag) / sum : 1
  }
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (d[lag] >= THRESHOLD) continue
    while (lag < maxLag && d[lag + 1] < d[lag]) lag++
    const [a, b, c] = [d[lag - 1], d[lag], d[lag + 1]]
    const bend = a - 2 * b + c
    const hz = r / (lag + (bend > 0 ? (a - c) / (2 * bend) : 0))
    return hz >= LOWEST_HZ && hz <= HIGHEST_HZ ? hzToMidi(hz) : null
  }
  return null
}
