import { openDB, type IDBPDatabase } from 'idb'
import { useEffect, useState } from 'preact/hooks'
import { INTERVALS, type Direction } from './music/theory'
import type { Answer } from './learn/learning'

export interface Settings {
  /** Fixed starting note as a pitch class, or null for random. */
  key: number | null
  low: number
  high: number
  tempo: number
  intervals: string[]
  directions: Direction[]
  unlockAll: boolean
  keyLabels: boolean
  voice: Voice
  /** How far off a sung note may be, in cents. */
  tolerance: number
  /** How long a sung note must be held, in ms. */
  hold: number
}

export type Voice = 'low' | 'middle' | 'high'
/** Where singing questions are played. Each spans two octaves so any key and octave fits. */
export const VOICES: Record<Voice, { name: string; low: number; high: number }> = {
  low: { name: 'Low (bass, baritone)', low: 40, high: 64 },
  middle: { name: 'Middle (tenor, alto)', low: 48, high: 72 },
  high: { name: 'High (soprano, child)', low: 57, high: 81 },
}

export const DEFAULTS: Settings = {
  key: null,
  low: 48,
  high: 84,
  tempo: 80,
  intervals: ['m3', 'M3', 'P4', 'P5'],
  directions: ['asc'],
  unlockAll: false,
  keyLabels: true,
  voice: 'middle',
  tolerance: 40,
  hold: 600,
}
export const RANGE_MIN = 36
export const RANGE_MAX = 96
export const RANGE_SPAN = 24 // smallest range that always fits an octave in any key

const isInt = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi

/** Turn anything (old save, hand-edited backup) into valid settings. */
export function cleanSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const s: Settings = { ...DEFAULTS }
  if (r.key === null || isInt(r.key, 0, 11)) s.key = r.key as number | null
  if (isInt(r.low, RANGE_MIN, RANGE_MAX) && isInt(r.high, RANGE_MIN, RANGE_MAX) && r.high - r.low >= RANGE_SPAN) {
    s.low = r.low
    s.high = r.high
  }
  if (isInt(r.tempo, 40, 160)) s.tempo = r.tempo
  if (Array.isArray(r.intervals)) {
    const ids = INTERVALS.map((i) => i.id).filter((id) => (r.intervals as unknown[]).includes(id))
    if (ids.length >= 2) s.intervals = ids
  }
  if (Array.isArray(r.directions)) {
    const ds = (['asc', 'desc', 'together'] as const).filter((d) => (r.directions as unknown[]).includes(d))
    if (ds.length) s.directions = ds
  }
  if (typeof r.unlockAll === 'boolean') s.unlockAll = r.unlockAll
  if (typeof r.keyLabels === 'boolean') s.keyLabels = r.keyLabels
  if (typeof r.voice === 'string' && Object.hasOwn(VOICES, r.voice)) s.voice = r.voice as Voice
  if (isInt(r.tolerance, 10, 45)) s.tolerance = r.tolerance
  if (isInt(r.hold, 200, 2000)) s.hold = r.hold
  return s
}

export function cleanAnswers(raw: unknown): Answer[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (a): a is Answer =>
      !!a &&
      typeof a === 'object' &&
      Number.isFinite(a.ts) &&
      [a.ex, a.item, a.variant, a.chosen].every((v) => typeof v === 'string') &&
      typeof a.ok === 'boolean' &&
      (a.level === null || Number.isInteger(a.level)),
  )
}

class Store {
  settings = DEFAULTS
  log: Answer[] = []
  /** False when the browser refuses storage, e.g. some private windows. */
  persistent = true
  private db: IDBPDatabase | null = null
  private listeners = new Set<() => void>()

  async init() {
    try {
      this.db = await openDB('ear-trainer', 1, {
        upgrade(db) {
          db.createObjectStore('answers', { keyPath: 'ts' })
          db.createObjectStore('kv')
        },
      })
      this.log = cleanAnswers(await this.db.getAll('answers'))
      this.settings = cleanSettings(await this.db.get('kv', 'settings'))
    } catch (e) {
      console.warn('Progress cannot be saved in this browser', e)
      this.db = null
      this.persistent = false
    }
    this.emit()
  }

  private async write(fn: (db: IDBPDatabase) => Promise<unknown>) {
    if (!this.db) return
    try {
      await fn(this.db)
    } catch (e) {
      console.warn('Save failed', e)
      this.persistent = false
      this.emit()
    }
  }

  async setSettings(patch: Partial<Settings>) {
    this.settings = cleanSettings({ ...this.settings, ...patch })
    this.emit()
    await this.write((db) => db.put('kv', this.settings, 'settings'))
  }

  async addAnswer(a: Omit<Answer, 'ts'>) {
    const lastTs = this.log.length ? this.log[this.log.length - 1].ts : 0
    const full = { ...a, ts: Math.max(Date.now(), lastTs + 1) }
    this.log = [...this.log, full]
    this.emit()
    // Ask the browser to keep our data once there is something worth keeping.
    if (this.log.length === 1) void navigator.storage?.persist?.().catch(() => {})
    await this.write((db) => db.put('answers', full))
  }

  exportJson(): string {
    return JSON.stringify({ app: 'ear-trainer', version: 1, settings: this.settings, answers: this.log })
  }

  /** Adds a backup to what is already here. Returns how many answers were new. */
  async importJson(text: string): Promise<number> {
    const data = JSON.parse(text)
    if (data?.app !== 'ear-trainer') throw new Error('Not an Ear Trainer backup')
    const have = new Set(this.log.map((a) => a.ts))
    const fresh = cleanAnswers(data.answers).filter((a) => !have.has(a.ts) && have.add(a.ts))
    this.log = [...this.log, ...fresh].sort((a, b) => a.ts - b.ts)
    this.settings = cleanSettings(data.settings)
    this.emit()
    await this.write(async (db) => {
      const tx = db.transaction(['answers', 'kv'], 'readwrite')
      for (const a of fresh) void tx.objectStore('answers').put(a)
      void tx.objectStore('kv').put(this.settings, 'settings')
      await tx.done
    })
    return fresh.length
  }

  async clearProgress() {
    this.log = []
    this.emit()
    await this.write((db) => db.clear('answers'))
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  private emit() {
    this.listeners.forEach((l) => l())
  }
}

export const store = new Store()

export function useStore() {
  const [, tick] = useState(0)
  useEffect(() => store.subscribe(() => tick((n) => n + 1)), [])
  return store
}
