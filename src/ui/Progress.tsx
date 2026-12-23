import { useState } from 'preact/hooks'
import { EXERCISES, type ExerciseId, accuracyByItem, confusedPairs, dayStreak, streaks } from '../learn/learning'
import { INTERVALS, interval } from '../music/theory'
import { useStore } from '../store'

export function Progress() {
  const { log } = useStore()
  const used = Object.values(EXERCISES).filter((e) => log.some((a) => a.ex === e.id))
  const [picked, setPicked] = useState<ExerciseId | null>(null)
  const ex = picked ?? used[0]?.id ?? 'intervals'
  if (!log.length)
    return (
      <div class="page">
        <h1>Progress</h1>
        <p>Answer a few questions and your accuracy, streaks and mix-ups will show here.</p>
        <a class="primary" href="#/">Choose a level</a>
      </div>
    )
  const right = log.filter((a) => a.ok).length
  const s = streaks(log)
  const days = dayStreak(log)
  const by = accuracyByItem(log, ex)
  const pairs = confusedPairs(log, ex).slice(0, 5)
  const pct = (r: number, t: number) => Math.round((r / t) * 100)
  return (
    <div class="page">
      <h1>Progress</h1>
      <dl class="facts">
        <div><dt>Accuracy</dt><dd>{pct(right, log.length)}%</dd></div>
        <div><dt>Answered</dt><dd>{log.length}</dd></div>
        <div><dt>Right in a row</dt><dd>{s.current}<small> best {s.best}</small></dd></div>
        <div><dt>Days in a row</dt><dd>{days}</dd></div>
      </dl>
      {used.length > 1 && (
        <div class="switch" role="group" aria-label="Show results for">
          {used.map((e) => <button key={e.id} type="button" aria-pressed={e.id === ex} onClick={() => setPicked(e.id)}>{e.name}</button>)}
        </div>
      )}
      <h2>Most confused</h2>
      {pairs.length ? (
        <ul class="pairs">
          {pairs.map((p) => (
            <li key={p.a + p.b}>
              <span>{interval(p.a).name} and {interval(p.b).name.toLowerCase()}</span>
              <b>{p.count}×</b>
            </li>
          ))}
        </ul>
      ) : (
        <p>No mix-ups yet.</p>
      )}
      <h2>By interval</h2>
      <table>
        <thead class="sr"><tr><th>Interval</th><th>Accuracy</th><th>Answers</th></tr></thead>
        <tbody>
          {INTERVALS.filter((i) => by.has(i.id)).map((i) => {
            const r = by.get(i.id)!
            return (
              <tr key={i.id}>
                <th scope="row">{i.name}</th>
                <td class="barcell"><span class="meter"><i style={{ width: `${pct(r.right, r.total)}%` }} /></span></td>
                <td>{pct(r.right, r.total)}%</td>
                <td class="dim">{r.right}/{r.total}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
