import type { NoteEvent } from '../audio/piano'
import { PASS_RATE, EXERCISES, levelStatus, type ExerciseId } from '../learn/learning'
import { intervalNotes, type Direction } from '../music/theory'
import { useStore } from '../store'

export const DIR_TEXT: Record<Direction, string> = { asc: 'going up', desc: 'going down', together: 'played together' }

export function phraseFor(start: number, id: string, dir: Direction, tempo: number): NoteEvent[] {
  const beat = 60 / tempo
  const [a, b] = intervalNotes(start, id, dir)
  return dir === 'together'
    ? [{ midi: a, at: 0, dur: beat * 2 }, { midi: b, at: 0, dur: beat * 2 }]
    : [{ midi: a, at: 0, dur: beat }, { midi: b, at: beat, dur: beat * 1.5 }]
}

/** How close the next level is. */
export function Goal({ ex, level }: { ex: ExerciseId; level: number | null }) {
  const { log } = useStore()
  const { levels, window } = EXERCISES[ex]
  if (level === null || level >= levels.length) return null
  const s = levelStatus(log, ex, level)
  if (s.passed) return null
  return (
    <p class="goal">
      {s.recentCount < window ? `${s.recentRight} right in ${s.recentCount} of ${window} answers.` : `${s.recentRight} right in your last ${window}.`}{' '}
      {window * PASS_RATE} opens the next level.
    </p>
  )
}

export interface Run {
  right: number
  total: number
  streak: number
}
export const addToRun = (r: Run, ok: boolean): Run => ({ right: r.right + (ok ? 1 : 0), total: r.total + 1, streak: ok ? r.streak + 1 : 0 })

export function PracticeBar({ ex, level, run }: { ex: ExerciseId; level: number | null; run: Run }) {
  return (
    <header class="bar">
      <a class="back" href={`#/${ex === 'intervals' ? '' : ex}`} aria-label="Back to levels">←</a>
      <h1>{EXERCISES[ex].name}, {level === null ? 'custom' : `level ${level}`}</h1>
      <p class="tally" aria-label={`${run.right} right out of ${run.total}`}>
        {run.total > 0 && <>{run.right}/{run.total}{run.streak > 1 && <span> · {run.streak} in a row</span>}</>}
      </p>
    </header>
  )
}
