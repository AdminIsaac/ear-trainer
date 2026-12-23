import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { Judge, sungInterval, type Hint, type Reading, type Verdict } from '../audio/judge'
import { mic, useMic, type MicState } from '../audio/mic'
import { piano, usePiano } from '../audio/piano'
import {
  EXERCISES, SKIPPED, candidatesFor, customFor, pickItem, pickStart, unlockedLevel, type Candidate,
} from '../learn/learning'
import { INTERVALS, interval, intervalNoteNames, intervalNotes, noteName } from '../music/theory'
import { VOICES, useStore } from '../store'
import { Keyboard, type Mark } from './Keyboard'
import { DIR_TEXT, Goal, PracticeBar, addToRun, phraseFor } from './shared'

type SungDir = 'asc' | 'desc'
interface Question extends Candidate {
  variant: SungDir
  start: number
}
interface Result {
  chosen: string
  cents: number
}

const MIC_HELP: Partial<Record<MicState, string>> = {
  denied: "The microphone is blocked for this app. Allow it in your browser's site settings, then try again.",
  missing: 'No microphone was found. Connect one, then try again.',
  insecure: 'Browsers only allow the microphone on a secure (https) address, so singing is off here.',
  failed: 'The microphone stopped or is in use by another app. Close the other app, then try again.',
}

const QUIET: Reading = { midi: null, progress: 0, hint: null, done: null }

export function Sing({ ex, level }: { ex: 'sing' | 'echo'; level: number | null }) {
  const store = useStore()
  const { settings, log } = store
  const sound = usePiano()
  const { state: micState } = useMic()
  const { levels } = EXERCISES[ex]
  const def = levels.find((l) => l.n === level)
  const { items, variants } = def ?? customFor(ex, settings.intervals, settings.directions)

  const [q, setQ] = useState<Question | null>(null)
  const [step, setStep] = useState<1 | 2>(2)
  const [result, setResult] = useState<Result | null>(null)
  const [openedNext, setOpenedNext] = useState(false)
  const [sounding, setSounding] = useState<ReadonlySet<number>>(new Set())
  const [run, setRun] = useState({ right: 0, total: 0, streak: 0 })
  const heading = useRef<HTMLHeadingElement>(null)
  const judge = useRef<Judge | null>(null)
  const show = useRef<(r: Reading) => void>(() => {})

  useEffect(() => {
    const onHide = () => {
      if (document.hidden) mic.stop()
      else if (judge.current) void mic.start()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      mic.onPitch = null
      mic.stop()
      piano.stop()
    }
  }, [])

  const rules = { toleranceCents: settings.tolerance, holdMs: settings.hold }
  const judgeFor = (question: Question, first: Verdict | null) => {
    const target = intervalNotes(question.start, question.item, question.variant)[1]
    if (ex === 'echo' && !first) return new Judge({ ...rules, target: question.start, start: null, patient: true })
    return new Judge({
      ...rules,
      target,
      start: question.item === 'P8' ? null : question.start,
      from: first ? { midi: first.midi, dir: question.variant } : undefined,
    })
  }

  /** Play the prompt: one note for "sing it", both for "sing it back". */
  const prompt = (question: Question) => {
    setSounding(new Set())
    const both = phraseFor(question.start, question.item, question.variant, settings.tempo)
    void piano.play(ex === 'echo' ? both : [{ ...both[0], dur: Math.max(1, both[0].dur) }])
  }
  const hear = (question: Question, id: string) => {
    void piano.play(phraseFor(question.start, id, question.variant, settings.tempo), (m) => setSounding(new Set([m])))
  }

  const next = async () => {
    if (!(await mic.start())) return
    const c = pickItem(candidatesFor(items, variants), log, ex, q)
    const variant = c.variant as SungDir
    const question = { item: c.item, variant, start: pickStart(interval(c.item).semis, variant, VOICES[settings.voice], settings.key) }
    judge.current = judgeFor(question, null)
    setQ(question)
    setStep(ex === 'echo' ? 1 : 2)
    setResult(null)
    setOpenedNext(false)
    prompt(question)
  }

  const finish = (question: Question, chosen: string, cents: number) => {
    const ok = chosen === question.item
    const entry = { ex, level, item: question.item, variant: question.variant, chosen, ok }
    if (level !== null && level < levels.length) {
      setOpenedNext(unlockedLevel(log, ex) <= level && unlockedLevel([...log, { ...entry, ts: Date.now() }], ex) > level)
    }
    // Keep the meter alive so the singer can try the note again.
    judge.current = new Judge({ ...rules, target: question.start, start: null, patient: true })
    setResult({ chosen, cents })
    setRun((r) => addToRun(r, ok))
    void store.addAnswer(entry)
  }

  useEffect(() => {
    mic.onPitch = (t, midi) => {
      if (!q || !judge.current) return
      const r = judge.current.feed(t, midi)
      if (result) return show.current({ ...QUIET, midi: r.midi })
      show.current(r)
      if (!r.done) return
      if (step === 1) {
        judge.current = judgeFor(q, r.done)
        setStep(2)
      } else if (r.done.ok) {
        finish(q, q.item, r.done.cents)
      } else {
        const semis = sungInterval(r.done.midi, q.start, q.variant, interval(q.item).semis)
        finish(q, INTERVALS.find((i) => i.semis === semis)!.id, r.done.cents)
      }
    }
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !sound.ready) return
      const onControl = (e.target as HTMLElement).closest?.('button, a, input, select')
      if (e.key === 'Enter' && !onControl && (!q || result)) void next()
      else if (e.key.toLowerCase() === 'r' && q) result ? hear(q, q.item) : prompt(q)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    if (result) heading.current?.focus({ preventScroll: true })
  }, [result])

  const { marks, focus } = useMemo(() => {
    const marks = new Map<number, Mark>()
    if (!q) return { marks, focus: [60, 72] }
    if (!result) {
      if (ex === 'sing') marks.set(q.start, { kind: 'start', label: noteName(q.start) })
      return { marks, focus: [q.start] }
    }
    const [a, b] = intervalNotes(q.start, q.item, q.variant)
    const names = intervalNoteNames(q.start, q.item, q.variant)
    marks.set(a, { kind: 'start', label: names[0] })
    marks.set(b, { kind: 'right', label: names[1] })
    if (result.chosen !== q.item && result.chosen !== SKIPPED) {
      marks.set(intervalNotes(q.start, result.chosen, q.variant)[1], { kind: 'wrong', label: intervalNoteNames(q.start, result.chosen, q.variant)[1] })
    }
    return { marks, focus: [...marks.keys()] }
  }, [q, result])

  const trouble = MIC_HELP[micState]
  const way = q?.variant === 'desc' ? 'down' : 'up'
  const sang = result && result.chosen !== SKIPPED && result.chosen !== q?.item ? result.chosen : null
  const right = result?.chosen === q?.item

  const hintText = (h: Hint) => {
    if (!q || !h) return ''
    return {
      flat: 'A little flat. Bring it up slightly.',
      sharp: 'A little sharp. Bring it down slightly.',
      start: `That's the ${ex === 'echo' ? 'first' : 'starting'} note. Now go ${way}.`,
      direction: `Right note name. Now sing it ${q.variant === 'desc' ? 'below' : 'above'} the first.`,
      different: "That isn't the first note yet. Replay it and match.",
    }[h]
  }

  return (
    <div class="practice">
      <PracticeBar ex={ex} level={level} run={run} />

      <div class="stage">
        {trouble || (q && micState === 'off') ? (
          <div class="prompt">
            <h2>{trouble ? "The microphone isn't available" : 'The microphone is paused'}</h2>
            <p role="alert">{trouble ?? 'It switches off when you leave the app.'}</p>
            <div class="row">
              {micState !== 'insecure' && <button type="button" class="primary" onClick={() => void (q ? mic.start() : next())}>{trouble ? 'Try again' : 'Turn on'}</button>}
              <a class="button" href="#/">Name intervals instead</a>
            </div>
          </div>
        ) : !q ? (
          <div class="prompt">
            <h2>{def?.title ?? 'Your own selection'}</h2>
            <p>{ex === 'sing' ? "You'll hear one note and be given an interval. Sing the second note and hold it." : "You'll hear two notes. Sing the first and hold it, then the second."}</p>
            <p>Any octave is fine. Your voice stays on this device and is never recorded.</p>
            {sound.error ? (
              <>
                <p role="alert">The piano sounds didn't load. Check your connection and try again.</p>
                <button type="button" class="primary" onClick={() => void piano.load()}>Try again</button>
              </>
            ) : (
              <button type="button" class="primary" disabled={!sound.ready || micState === 'asking'} onClick={() => void next()}>
                {!sound.ready ? `Loading piano ${Math.round(sound.progress * 100)}%` : micState === 'asking' ? 'Waiting for microphone' : 'Start'}
              </button>
            )}
          </div>
        ) : !result ? (
          <div class="prompt">
            <h2>
              {ex === 'sing' ? <>{interval(q.item).name} {way} from {noteName(q.start)}</> : step === 1 ? 'Sing the first note' : 'Now the second note'}
            </h2>
            <p>{ex === 'sing' ? 'Sing it and hold.' : step === 1 ? 'Match it and hold.' : 'Hold it steady.'}</p>
            <div class="row">
              <button type="button" class="primary" onClick={() => prompt(q)}>Replay</button>
              <button type="button" onClick={() => { piano.stop(); finish(q, SKIPPED, 0) }}>Show answer</button>
            </div>
          </div>
        ) : (
          <div class={`prompt ${right ? 'is-right' : 'is-wrong'}`}>
            <h2 ref={heading} tabIndex={-1}>
              <span class="verdict">{right ? '✓ Right.' : sang ? '✕ Not quite.' : 'Answer:'}</span> {interval(q.item).name}
            </h2>
            <p>
              {intervalNoteNames(q.start, q.item, q.variant).join(' to ')}, {DIR_TEXT[q.variant]}
              {right && <>. You were {centsText(result.cents)}</>}
              {sang && <>. You sang a {interval(sang).name.toLowerCase()}, {intervalNoteNames(q.start, sang, q.variant).join(' to ')}</>}
            </p>
            {openedNext && <p class="unlocked">Level {level! + 1} is open</p>}
            <div class="row">
              <button type="button" class={`hear ${sang ? 'right' : ''}`} onClick={() => hear(q, q.item)}>Hear answer</button>
              {sang && <button type="button" class="hear wrong" onClick={() => hear(q, sang)}>Hear mine</button>}
              <button type="button" class="primary" onClick={() => void next()}>Next</button>
            </div>
          </div>
        )}
      </div>

      <Meter connect={(fn) => (show.current = fn)} tolerance={settings.tolerance} hintText={hintText} live={!!q && micState === 'on'} />
      <Goal ex={ex} level={level} />
      <Keyboard focus={focus} marks={marks} sounding={sounding} labels={settings.keyLabels} />
    </div>
  )
}

const centsText = (cents: number) => {
  const c = Math.round(cents)
  return Math.abs(c) < 3 ? 'in tune' : `${Math.abs(c)} cents ${c < 0 ? 'flat' : 'sharp'}`
}

/** Live note, tuning needle and hold bar. Keeps its own state so only it redraws 40 times a second. */
function Meter(props: { connect: (fn: (r: Reading) => void) => void; tolerance: number; hintText: (h: Hint) => string; live: boolean }) {
  const [r, setR] = useState(QUIET)
  props.connect(setR)
  const heard = props.live ? r.midi : null
  const near = heard === null ? 0 : Math.round(heard)
  const cents = heard === null ? 0 : (heard - near) * 100
  const inside = heard !== null && Math.abs(cents) <= props.tolerance
  return (
    <div class="tuner">
      <div class="tuner-read" aria-hidden="true">
        <b data-testid="sung">{heard === null ? '–' : noteName(near)}</b>
        <span>{heard === null ? (props.live ? 'Listening' : 'Mic off') : centsText(cents)}</span>
      </div>
      <div class="tuner-track" aria-hidden="true">
        <i class="zone" style={{ left: `${50 - props.tolerance}%`, width: `${props.tolerance * 2}%` }} />
        <i class="mid" />
        {heard !== null && <i class={`needle ${inside ? 'in' : ''}`} style={{ left: `${50 + cents}%` }} />}
      </div>
      <div class="tuner-ends" aria-hidden="true"><span>flat</span><span>sharp</span></div>
      <div class="hold" role="progressbar" aria-label="Hold" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r.progress * 4) * 25}>
        <i style={{ width: `${(props.live ? r.progress : 0) * 100}%` }} />
      </div>
      <p class="hint" role="status">{props.live ? props.hintText(r.hint) : ''}</p>
    </div>
  )
}
