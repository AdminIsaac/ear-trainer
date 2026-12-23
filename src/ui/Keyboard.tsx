import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { piano } from '../audio/piano'
import { isBlack, noteNameOctave } from '../music/theory'

export type Mark = { kind: 'start' | 'right' | 'wrong'; label: string }

const LOWEST = 33 // A1
const HIGHEST = 98 // D7
const MIN_KEY = 38 // px per white key, wide enough for a thumb

const whitesBetween = (lo: number, hi: number) => {
  let n = 0
  for (let m = lo; m <= hi; m++) if (!isBlack(m)) n++
  return n
}
const TOTAL = whitesBetween(LOWEST, HIGHEST)

const nextWhite = (m: number, dir: 1 | -1) => {
  do m += dir
  while (isBlack(m))
  return m
}

/** Move `n` white keys from `m`. */
const walk = (m: number, n: number) => {
  for (let i = 0; i < Math.abs(n); i++) m = nextWhite(m, n > 0 ? 1 : -1)
  return m
}

const clampFirst = (first: number, count: number) => {
  const last = walk(HIGHEST, -(count - 1))
  return Math.max(LOWEST, Math.min(last, first))
}

const centred = (focus: number[], count: number) => {
  let lo = Math.min(...focus)
  let hi = Math.max(...focus)
  if (isBlack(lo)) lo--
  if (isBlack(hi)) hi++
  return clampFirst(walk(lo, -Math.max(0, Math.floor((count - whitesBetween(lo, hi)) / 2))), count)
}

export function Keyboard(props: {
  /** The view moves to show these notes whenever they change. */
  focus: number[]
  marks: Map<number, Mark>
  sounding: ReadonlySet<number>
  labels: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const [count, setCount] = useState(10)
  const [first, setFirst] = useState(60)
  const [down, setDown] = useState<ReadonlySet<number>>(new Set())
  const [tabKey, setTabKey] = useState<number | null>(null)
  const pointers = useRef(new Map<number, { midi: number; release: () => void }>())

  useLayoutEffect(() => {
    const el = box.current!
    const fit = () => setCount(Math.max(9, Math.min(TOTAL, Math.floor(el.clientWidth / MIN_KEY))))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const focusKey = props.focus.join()
  useLayoutEffect(() => {
    if (props.focus.length) setFirst(centred(props.focus, count))
  }, [focusKey, count])

  const sync = () => setDown(new Set([...pointers.current.values()].map((p) => p.midi)))
  const letGo = (id: number) => {
    pointers.current.get(id)?.release()
    pointers.current.delete(id)
    sync()
  }
  useEffect(() => {
    const up = (e: PointerEvent) => pointers.current.has(e.pointerId) && letGo(e.pointerId)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      pointers.current.forEach((p) => p.release())
    }
  }, [])

  const keyAt = (e: PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-midi]')
    return el && box.current!.contains(el) ? Number(el.dataset.midi) : null
  }
  const touch = (e: PointerEvent) => {
    if (e.type === 'pointerdown' ? e.button !== 0 : !pointers.current.has(e.pointerId)) return
    const midi = keyAt(e)
    const held = pointers.current.get(e.pointerId)
    if (midi === null || held?.midi === midi) return
    held?.release()
    pointers.current.set(e.pointerId, { midi, release: piano.press(midi) })
    sync()
  }

  const last = walk(first, count - 1)
  const keys: number[] = []
  for (let m = first; m <= last; m++) keys.push(m)
  const whites = keys.filter((m) => !isBlack(m))
  const w = 100 / count
  const tabStop = tabKey !== null && keys.includes(tabKey) ? tabKey : first

  const onKeyDown = (e: KeyboardEvent, midi: number) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) {
        const release = piano.press(midi)
        setTimeout(release, 500)
      }
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      const to = midi + (e.key === 'ArrowRight' ? 1 : -1)
      if (!keys.includes(to)) return
      setTabKey(to)
      box.current!.querySelector<HTMLElement>(`[data-midi="${to}"]`)?.focus()
    }
  }

  const renderKey = (m: number) => {
    const black = isBlack(m)
    const mark = props.marks.get(m)
    const left = black ? whites.indexOf(m - 1) * w + w * 0.69 : whites.indexOf(m) * w
    const isC = m % 12 === 0
    return (
      <button
        key={m}
        type="button"
        data-midi={m}
        tabIndex={m === tabStop ? 0 : -1}
        aria-label={noteNameOctave(m) + (mark ? `, ${mark.label}` : '')}
        class={`key ${black ? 'black' : 'white'} ${mark ? `mark-${mark.kind}` : ''} ${down.has(m) || props.sounding.has(m) ? 'down' : ''}`}
        style={{ left: `${left}%`, width: `${black ? w * 0.62 : w}%` }}
        onKeyDown={(e) => onKeyDown(e, m)}
      >
        {mark ? <span class="mark">{mark.label}</span> : props.labels && !black ? <span class={isC ? 'name c' : 'name'}>{isC ? noteNameOctave(m) : noteNameOctave(m)[0]}</span> : null}
      </button>
    )
  }

  const shift = (n: number) => setFirst((f) => clampFirst(walk(f, n), count))
  return (
    <section class="keyboard" aria-label="Piano keyboard">
      <div class="felt">
        <button type="button" class="shift" onClick={() => shift(-7)} disabled={first <= LOWEST} aria-label="Lower octave">◀</button>
        <button type="button" class="shift" onClick={() => shift(7)} disabled={last >= HIGHEST} aria-label="Higher octave">▶</button>
      </div>
      <div class="keys" ref={box} onPointerDown={touch} onPointerMove={touch} onContextMenu={(e) => e.preventDefault()}>
        {whites.map(renderKey)}
        {keys.filter(isBlack).map(renderKey)}
      </div>
    </section>
  )
}
