import type { Direction } from '../music/theory'

export interface Answer {
  /** Time answered in ms. Also the unique key. */
  ts: number
  ex: string
  /** Level number, or null for custom practice. */
  level: number | null
  item: string
  variant: string
  chosen: string
  ok: boolean
}

export interface Candidate {
  item: string
  variant: Direction
}

export interface Level {
  n: number
  title: string
  items: string[]
  variants: Direction[]
}

export const PASS_RATE = 0.8

export const INTERVAL_LEVELS: Level[] = [
  { n: 1, title: 'Wide and easy', items: ['M3', 'P5', 'P8'], variants: ['asc'] },
  { n: 2, title: 'Add steps and 4ths', items: ['M2', 'M3', 'P4', 'P5', 'P8'], variants: ['asc'] },
  { n: 3, title: 'Major against minor', items: ['m2', 'M2', 'm3', 'M3', 'P4', 'P5', 'P8'], variants: ['asc'] },
  { n: 4, title: 'Going down', items: ['m2', 'M2', 'm3', 'M3', 'P4', 'P5', 'P8'], variants: ['desc'] },
  { n: 5, title: 'Add 6ths', items: ['m3', 'M3', 'P4', 'P5', 'm6', 'M6', 'P8'], variants: ['asc', 'desc'] },
  { n: 6, title: 'Notes together', items: ['m3', 'M3', 'P4', 'P5', 'm6', 'M6', 'P8'], variants: ['together'] },
  { n: 7, title: 'Tritone and 7ths', items: ['P4', 'TT', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'], variants: ['asc', 'desc'] },
  { n: 8, title: 'All twelve, up and down', items: ['m2', 'M2', 'm3', 'M3', 'P4', 'TT', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'], variants: ['asc', 'desc'] },
  { n: 9, title: 'All twelve, every way', items: ['m2', 'M2', 'm3', 'M3', 'P4', 'TT', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'], variants: ['asc', 'desc', 'together'] },
]

export const SING_LEVELS: Level[] = [
  { n: 1, title: 'First steps up', items: ['M2', 'M3', 'P5'], variants: ['asc'] },
  { n: 2, title: 'Add minor 3rds and 4ths', items: ['M2', 'm3', 'M3', 'P4', 'P5'], variants: ['asc'] },
  { n: 3, title: 'Going down', items: ['m2', 'M2', 'm3', 'M3', 'P4', 'P5'], variants: ['desc'] },
  { n: 4, title: 'Up and down', items: ['m2', 'M2', 'm3', 'M3', 'P4', 'P5'], variants: ['asc', 'desc'] },
  { n: 5, title: 'Add 6ths', items: ['m3', 'M3', 'P4', 'P5', 'm6', 'M6'], variants: ['asc', 'desc'] },
  { n: 6, title: 'Tritone and 7ths', items: ['P4', 'TT', 'P5', 'M6', 'm7', 'M7'], variants: ['asc', 'desc'] },
  { n: 7, title: 'Everything', items: ['m2', 'M2', 'm3', 'M3', 'P4', 'TT', 'P5', 'm6', 'M6', 'm7', 'M7'], variants: ['asc', 'desc'] },
]

export type ExerciseId = 'intervals' | 'sing' | 'echo'
export interface Exercise {
  id: ExerciseId
  name: string
  about: string
  levels: Level[]
  /** How many recent answers decide whether the next level opens. */
  window: number
}
export const EXERCISES: Record<ExerciseId, Exercise> = {
  intervals: { id: 'intervals', name: 'Name it', about: 'Hear two notes and name the interval.', levels: INTERVAL_LEVELS, window: 20 },
  sing: { id: 'sing', name: 'Sing it', about: 'Hear one note, then sing the interval you are given.', levels: SING_LEVELS, window: 10 },
  echo: {
    id: 'echo',
    name: 'Sing it back',
    about: 'Hear two notes, then sing them both.',
    // Singing both notes shows the direction, so the octave can be tested here.
    levels: SING_LEVELS.map((l) => (l.n === 3 || l.n === 7 ? { ...l, items: [...l.items, 'P8'] } : l)),
    window: 10,
  },
}
export const isExercise = (s: string): s is ExerciseId => Object.hasOwn(EXERCISES, s)

/** What custom practice can use. Notes sung one at a time have no "together", and a lone octave is just the same note. */
export function customFor(ex: ExerciseId, items: string[], variants: Direction[]): { items: string[]; variants: Direction[] } {
  if (ex === 'intervals') return { items, variants }
  const i = ex === 'sing' ? items.filter((x) => x !== 'P8') : items
  const v = variants.filter((x) => x !== 'together')
  return { items: i, variants: v.length ? v : ['asc'] }
}

/** Recorded as the choice when the singer asks to see the answer. */
export const SKIPPED = 'skip'

export const candidatesFor = (items: string[], variants: Direction[]): Candidate[] =>
  items.flatMap((item) => variants.map((variant) => ({ item, variant })))

/** Higher means asked more often: 1 when solid, up to about 5 when usually wrong. */
export function weight(c: Candidate, log: Answer[], ex: string): number {
  let seen = 0
  let wrong = 0
  for (let i = log.length - 1; i >= 0 && seen < 10; i--) {
    const a = log[i]
    if (a.ex !== ex || a.item !== c.item || a.variant !== c.variant) continue
    seen++
    if (!a.ok) wrong++
  }
  return 1 + (4 * (wrong + 1)) / (seen + 2)
}

export function pickItem(
  candidates: Candidate[],
  log: Answer[],
  ex: string,
  last: Candidate | null,
  rng: () => number = Math.random,
): Candidate {
  if (!candidates.length) throw new Error('Nothing to practise')
  const weights = candidates.map((c) => {
    const repeat = last && c.item === last.item && c.variant === last.variant
    return weight(c, log, ex) * (repeat ? 0.25 : 1)
  })
  let r = rng() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i]
    if (r < 0) return candidates[i]
  }
  return candidates[candidates.length - 1]
}

/** Pick a starting note that keeps every note inside the range. */
export function pickStart(
  semis: number,
  dir: Direction,
  range: { low: number; high: number },
  key: number | null,
  rng: () => number = Math.random,
): number {
  const lo = dir === 'desc' ? range.low + semis : range.low
  const hi = dir === 'desc' ? range.high : range.high - semis
  const starts: number[] = []
  for (let m = lo; m <= hi; m++) if (key === null || m % 12 === key) starts.push(m)
  if (!starts.length) throw new Error('Range is too small for this interval')
  return starts[Math.floor(rng() * starts.length)]
}

export interface LevelStatus {
  answered: number
  /** Correct answers in the most recent window. */
  recentRight: number
  recentCount: number
  passed: boolean
}

export function levelStatus(log: Answer[], ex: ExerciseId, level: number): LevelStatus {
  const { window } = EXERCISES[ex]
  const oks = log.filter((a) => a.ex === ex && a.level === level).map((a) => a.ok)
  let right = 0
  let passed = false
  for (let i = 0; i < oks.length; i++) {
    if (oks[i]) right++
    if (i >= window && oks[i - window]) right--
    if (i >= window - 1 && right >= window * PASS_RATE) passed = true
  }
  return { answered: oks.length, recentRight: right, recentCount: Math.min(oks.length, window), passed }
}

/** Highest open level. Passing is permanent: a bad day never locks a level again. */
export function unlockedLevel(log: Answer[], ex: ExerciseId): number {
  const { levels } = EXERCISES[ex]
  let open = 1
  while (open < levels.length && levelStatus(log, ex, open).passed) open++
  return open
}

export function streaks(log: Answer[]): { current: number; best: number } {
  let run = 0
  let best = 0
  for (const a of log) {
    run = a.ok ? run + 1 : 0
    best = Math.max(best, run)
  }
  return { current: run, best }
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

/** Days in a row with practice, counting today or yesterday as still alive. */
export function dayStreak(log: Answer[], now = new Date()): number {
  const days = new Set(log.map((a) => dayKey(new Date(a.ts))))
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12)
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1)
  let n = 0
  while (days.has(dayKey(d))) {
    n++
    d.setDate(d.getDate() - 1)
  }
  return n
}

export function confusedPairs(log: Answer[], ex: string): { a: string; b: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const x of log) {
    if (x.ex !== ex || x.ok || x.chosen === SKIPPED) continue
    const k = [x.item, x.chosen].sort().join('|')
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  return [...counts]
    .map(([k, count]) => ({ a: k.split('|')[0], b: k.split('|')[1], count }))
    .sort((x, y) => y.count - x.count)
}

export function accuracyByItem(log: Answer[], ex: string): Map<string, { right: number; total: number }> {
  const out = new Map<string, { right: number; total: number }>()
  for (const a of log) {
    if (a.ex !== ex) continue
    const s = out.get(a.item) ?? { right: 0, total: 0 }
    s.total++
    if (a.ok) s.right++
    out.set(a.item, s)
  }
  return out
}
