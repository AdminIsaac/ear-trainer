import { EXERCISES, customFor, levelStatus, unlockedLevel, type ExerciseId } from '../learn/learning'
import { DIRECTIONS } from '../music/theory'
import { useStore } from '../store'

export function Home({ ex }: { ex: ExerciseId }) {
  const { log, settings } = useStore()
  const { levels, about, window } = EXERCISES[ex]
  const open = settings.unlockAll ? levels.length : unlockedLevel(log, ex)
  const custom = customFor(ex, settings.intervals, settings.directions)
  const dirs = DIRECTIONS.filter((d) => custom.variants.includes(d.id)).map((d) => d.name.toLowerCase()).join(', ')
  const count = (n: number) => `${n} interval${n === 1 ? '' : 's'}`
  return (
    <div class="page">
      <h1>Intervals</h1>
      <nav class="switch" aria-label="Exercise">
        {Object.values(EXERCISES).map((e) => (
          <a key={e.id} href={`#/${e.id === 'intervals' ? '' : e.id}`} aria-current={e.id === ex ? 'page' : undefined}>{e.name}</a>
        ))}
      </nav>
      <p>{about}</p>
      <ol class="levels">
        {levels.map((l) => {
          const s = levelStatus(log, ex, l.n)
          const body = (
            <>
              <span class="n">{l.n}</span>
              <span class="t">
                {l.title}
                <small>
                  {l.n > open ? 'Locked' : s.passed ? 'Passed' : s.answered ? `${s.recentRight} right in last ${s.recentCount}` : count(l.items.length)}
                </small>
              </span>
              <span class="meter" aria-hidden="true">
                <i style={{ width: `${(s.passed ? 1 : s.recentRight / window) * 100}%` }} />
              </span>
            </>
          )
          return (
            <li key={l.n}>
              {l.n > open ? <div class="level locked">{body}</div> : <a class="level" href={`#/practice/${ex}/${l.n}`}>{body}</a>}
            </li>
          )
        })}
      </ol>
      <a class="level custom" href={`#/practice/${ex}/custom`}>
        <span class="n">+</span>
        <span class="t">
          Custom practice
          <small>{count(custom.items.length)}, {dirs}</small>
        </span>
      </a>
    </div>
  )
}
