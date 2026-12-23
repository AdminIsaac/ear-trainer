import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { INTERVALS, intervalNoteNames, intervalNotes, noteNameOctave, type Direction } from '../src/music/theory'
import {
  type Answer, confusedPairs, candidatesFor, customFor, dayStreak, levelStatus, pickItem, pickStart, streaks, unlockedLevel,
} from '../src/learn/learning'
import { DEFAULTS, cleanSettings, store } from '../src/store'

let t = 0
const ans = (p: Partial<Answer>): Answer => ({ ts: ++t, ex: 'intervals', level: 1, item: 'M3', variant: 'asc', chosen: 'M3', ok: true, ...p })
const many = (n: number, p: Partial<Answer>) => Array.from({ length: n }, () => ans(p))
const DIRS: Direction[] = ['asc', 'desc', 'together']

describe('theory', () => {
  it('names notes', () => {
    expect(noteNameOctave(60)).toBe('C4')
    expect(noteNameOctave(69)).toBe('A4')
  })
  it('spells intervals by letter', () => {
    expect(intervalNoteNames(60, 'm3', 'asc')).toEqual(['C', 'E♭'])
    expect(intervalNoteNames(62, 'M3', 'asc')).toEqual(['D', 'F♯'])
    expect(intervalNoteNames(60, 'M3', 'desc')).toEqual(['C', 'A♭'])
    expect(intervalNoteNames(64, 'P4', 'desc')).toEqual(['E', 'B'])
    expect(intervalNoteNames(66, 'M7', 'asc')).toEqual(['F♯', 'E♯'])
  })
  it('has the right distance for every interval and direction', () => {
    for (const i of INTERVALS) for (const d of DIRS) {
      const [a, b] = intervalNotes(60, i.id, d)
      expect(b - a).toBe(d === 'desc' ? -i.semis : i.semis)
    }
  })
})

describe('question picking', () => {
  it('stays in range and key for every interval, key and direction', () => {
    const range = { low: 48, high: 72 }
    for (const i of INTERVALS) for (const d of DIRS) for (let key = 0; key < 12; key++) for (const r of [0, 0.5, 0.999]) {
      const notes = intervalNotes(pickStart(i.semis, d, range, key, () => r), i.id, d)
      expect(notes[0] % 12).toBe(key)
      expect(Math.min(...notes)).toBeGreaterThanOrEqual(48)
      expect(Math.max(...notes)).toBeLessThanOrEqual(72)
    }
  })
  it('asks weak items more often', () => {
    const log = [...many(10, { item: 'm6', chosen: 'M6', ok: false }), ...many(10, { item: 'P5', chosen: 'P5' })]
    const c = candidatesFor(['m6', 'P5'], ['asc'])
    let weak = 0
    for (let i = 0; i < 1000; i++) if (pickItem(c, log, 'intervals', null, () => i / 1000).item === 'm6') weak++
    expect(weak).toBeGreaterThan(700)
    expect(weak).toBeLessThan(950)
  })
})

describe('levels', () => {
  it('needs 20 answers at 80%', () => {
    expect(levelStatus(many(19, {}), 'intervals', 1).passed).toBe(false)
    expect(levelStatus(many(20, {}), 'intervals', 1).passed).toBe(true)
    expect(levelStatus([...many(5, { ok: false }), ...many(15, {})], 'intervals', 1).passed).toBe(false)
    expect(levelStatus([...many(4, { ok: false }), ...many(16, {})], 'intervals', 1).passed).toBe(true)
  })
  it('uses a sliding window and never locks again', () => {
    const log = [...many(30, { ok: false }), ...many(16, {})]
    expect(unlockedLevel(log, 'intervals')).toBe(2)
    expect(unlockedLevel([...log, ...many(40, { ok: false })], 'intervals')).toBe(2)
  })
  it('needs 10 answers for singing', () => {
    expect(unlockedLevel(many(9, { ex: 'sing' }), 'sing')).toBe(1)
    expect(unlockedLevel(many(10, { ex: 'sing' }), 'sing')).toBe(2)
    expect(unlockedLevel(many(10, { ex: 'sing' }), 'echo')).toBe(1)
  })
  it('keeps custom singing singable', () => {
    expect(customFor('sing', ['M3', 'P8'], ['together'])).toEqual({ items: ['M3'], variants: ['asc'] })
    expect(customFor('echo', ['M3', 'P8'], ['desc', 'together'])).toEqual({ items: ['M3', 'P8'], variants: ['desc'] })
  })
  it('ignores custom practice', () => {
    expect(unlockedLevel(many(50, { level: null }), 'intervals')).toBe(1)
  })
})

describe('stats', () => {
  it('counts streaks', () => {
    expect(streaks([...many(3, {}), ans({ ok: false }), ...many(2, {})])).toEqual({ current: 2, best: 3 })
  })
  it('merges confused pairs in either order', () => {
    const log = [ans({ item: 'm6', chosen: 'M6', ok: false }), ans({ item: 'M6', chosen: 'm6', ok: false })]
    expect(confusedPairs(log, 'intervals')).toEqual([{ a: 'M6', b: 'm6', count: 2 }])
  })
  it('does not call a skipped answer a mix-up', () => {
    expect(confusedPairs([ans({ chosen: 'skip', ok: false })], 'intervals')).toEqual([])
  })
  it('counts practice days', () => {
    const now = new Date(2026, 11, 23, 9)
    const on = (d: number) => ans({ ts: new Date(2026, 11, d, 20).getTime() })
    expect(dayStreak([on(20), on(21), on(22)], now)).toBe(3)
    expect(dayStreak([on(20)], now)).toBe(0)
  })
})

describe('storage', () => {
  it('repairs bad settings', () => {
    expect(cleanSettings({ low: 60, high: 65, tempo: 9999, intervals: ['x'], directions: [] })).toEqual(DEFAULTS)
    expect(cleanSettings(null)).toEqual(DEFAULTS)
  })
  it('saves, exports, and merges a backup without duplicates', async () => {
    await store.init()
    expect(store.persistent).toBe(true)
    const { ts: _, ...a } = ans({})
    await store.addAnswer(a)
    await store.addAnswer(a)
    const backup = store.exportJson()
    expect(await store.importJson(backup)).toBe(0)
    await store.clearProgress()
    expect(await store.importJson(backup)).toBe(2)
    await store.init()
    expect(store.log).toHaveLength(2)
    await expect(store.importJson('{}')).rejects.toThrow()
  })
})
