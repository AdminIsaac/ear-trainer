import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { piano, usePiano } from '../audio/piano'
import { INTERVALS, interval, intervalNoteNames, intervalNotes } from '../music/theory'
import { INTERVAL_LEVELS, candidatesFor, pickItem, pickStart, unlockedLevel, type Candidate } from '../learn/learning'
import { useStore } from '../store'
import { Keyboard, type Mark } from './Keyboard'
import { DIR_TEXT, Goal, PracticeBar, addToRun, phraseFor } from './shared'

const EX = 'intervals'
const HOTKEYS = '1234567890-='

interface Question extends Candidate {
  start: number
}

export function Practice({ level }: { level: number | null }) {
  const { settings, log, addAnswer } = bind(useStore())
  const sound = usePiano()
  const def = INTERVAL_LEVELS.find((l) => l.n === level)
  const items = def?.items ?? settings.intervals
  const variants = def?.variants ?? settings.directions
  const choices = INTERVALS.filter((i) => items.includes(i.id))

  const [q, setQ] = useState<Question | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [openedNext, setOpenedNext] = useState(false)
  const [sounding, setSounding] = useState<ReadonlySet<number>>(new Set())
  const [run, setRun] = useState({ right: 0, total: 0, streak: 0 })
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => () => piano.stop(), [])

  const hear = (question: Question, id = question.item, show = false) => {
    setSounding(new Set())
    const lit = new Set<number>()
    void piano.play(phraseFor(question.start, id, question.variant, settings.tempo), show
      ? (m) => {
          if (question.variant !== 'together') lit.clear()
          lit.add(m)
          setSounding(new Set(lit))
        }
      : undefined)
  }

  const next = () => {
    const c = pickItem(candidatesFor(items, variants), log, EX, q)
    const start = pickStart(interval(c.item).semis, c.variant, settings, settings.key)
    const question = { ...c, start }
    setQ(question)
    setChosen(null)
    setOpenedNext(false)
    hear(question)
  }

  const answer = (id: string) => {
    if (!q) return
    if (chosen !== null) return hear(q, id, true) // after answering, the buttons are for comparing
    const ok = id === q.item
    const entry = { ex: EX, level, item: q.item, variant: q.variant, chosen: id, ok }
    if (level !== null && level < INTERVAL_LEVELS.length) {
      const after = [...log, { ...entry, ts: Date.now() }]
      setOpenedNext(unlockedLevel(log, EX) <= level && unlockedLevel(after, EX) > level)
    }
    piano.stop()
    setSounding(new Set())
    setChosen(id)
    setRun((r) => addToRun(r, ok))
    void addAnswer(entry)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !sound.ready) return
      const onControl = (e.target as HTMLElement).closest?.('button, a, input, select')
      if (e.key === 'Enter' && !onControl && (!q || chosen !== null)) return next()
      if (!q) return
      if (e.key.toLowerCase() === 'r') return hear(q, q.item, chosen !== null)
      const i = HOTKEYS.indexOf(e.key)
      if (i >= 0 && i < choices.length) answer(choices[i].id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    if (chosen !== null) heading.current?.focus({ preventScroll: true })
  }, [chosen])

  const wrong = q && chosen !== null && chosen !== q.item
  const { marks, focus } = useMemo(() => {
    const marks = new Map<number, Mark>()
    if (!q) return { marks, focus: [60, 72] }
    if (chosen === null) return { marks, focus: [q.start] }
    const [a, b] = intervalNotes(q.start, q.item, q.variant)
    const names = intervalNoteNames(q.start, q.item, q.variant)
    marks.set(a, { kind: 'start', label: names[0] })
    marks.set(b, { kind: 'right', label: names[1] })
    if (chosen !== q.item) {
      marks.set(intervalNotes(q.start, chosen, q.variant)[1], {
        kind: 'wrong',
        label: intervalNoteNames(q.start, chosen, q.variant)[1],
      })
    }
    return { marks, focus: [...marks.keys()] }
  }, [q, chosen])

  return (
    <div class="practice">
      <PracticeBar ex={EX} level={level} run={run} />

      <div class="stage">
        {!q ? (
          <div class="prompt">
            <h2>{def?.title ?? 'Your own selection'}</h2>
            <p>You'll hear two notes. Pick the distance between them.</p>
            {sound.error ? (
              <>
                <p role="alert">The piano sounds didn't load. Check your connection and try again.</p>
                <button type="button" class="primary" onClick={() => void piano.load()}>Try again</button>
              </>
            ) : (
              <button type="button" class="primary" disabled={!sound.ready} onClick={next}>
                {sound.ready ? 'Start' : `Loading piano ${Math.round(sound.progress * 100)}%`}
              </button>
            )}
          </div>
        ) : chosen === null ? (
          <div class="prompt">
            <h2>Which interval is this?</h2>
            <p>{DIR_TEXT[q.variant][0].toUpperCase() + DIR_TEXT[q.variant].slice(1)}</p>
            <button type="button" class="primary" onClick={() => hear(q)}>Replay</button>
          </div>
        ) : (
          <div class={`prompt ${wrong ? 'is-wrong' : 'is-right'}`}>
            <h2 ref={heading} tabIndex={-1}>
              <span class="verdict">{wrong ? '✕ Not quite.' : '✓ Right.'}</span> {interval(q.item).name}
            </h2>
            <p>
              {intervalNoteNames(q.start, q.item, q.variant).join(' to ')}, {DIR_TEXT[q.variant]}
              {wrong && <>. You chose {interval(chosen).name.toLowerCase()}, {intervalNoteNames(q.start, chosen, q.variant).join(' to ')}</>}
            </p>
            {openedNext && <p class="unlocked">Level {level! + 1} is open</p>}
            <div class="row">
              {wrong ? (
                <>
                  <button type="button" class="hear right" onClick={() => hear(q, q.item, true)}>Hear answer</button>
                  <button type="button" class="hear wrong" onClick={() => hear(q, chosen, true)}>Hear mine</button>
                </>
              ) : (
                <button type="button" class="hear" onClick={() => hear(q, q.item, true)}>Replay</button>
              )}
              <button type="button" class="primary" onClick={next}>Next</button>
            </div>
          </div>
        )}
      </div>

      <div class="choices" role="group" aria-label="Answers">
        {choices.map((c, i) => (
          <button
            key={c.id}
            type="button"
            data-id={c.id}
            disabled={!q}
            title={`Key ${HOTKEYS[i]}`}
            class={chosen !== null && q ? (c.id === q.item ? 'right' : c.id === chosen ? 'wrong' : 'spent') : ''}
            onClick={() => answer(c.id)}
          >
            {c.name}
          </button>
        ))}
      </div>

      <Goal ex={EX} level={level} />

      <Keyboard focus={focus} marks={marks} sounding={sounding} labels={settings.keyLabels} />
    </div>
  )
}

const bind = (s: ReturnType<typeof useStore>) => ({
  settings: s.settings,
  log: s.log,
  addAnswer: s.addAnswer.bind(s),
})
