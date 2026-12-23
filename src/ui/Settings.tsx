import { useState } from 'preact/hooks'
import { DIRECTIONS, INTERVALS, KEY_NAMES, noteNameOctave } from '../music/theory'
import { RANGE_MAX, RANGE_MIN, RANGE_SPAN, VOICES, useStore, type Voice } from '../store'
import { usePwa } from './pwa'

export function Settings() {
  const store = useStore()
  const s = store.settings
  const pwa = usePwa()
  const [msg, setMsg] = useState('')
  const [confirming, setConfirming] = useState(false)

  const notes: number[] = []
  for (let m = RANGE_MIN; m <= RANGE_MAX; m++) if ([0, 5, 7].includes(m % 12)) notes.push(m)
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

  const save = () => {
    const url = URL.createObjectURL(new Blob([store.exportJson()], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `ear-trainer-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  }
  const restore = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    try {
      const n = await store.importJson(await file.text())
      setMsg(`Backup restored. ${n} new answers added.`)
    } catch {
      setMsg("That file isn't an Ear Trainer backup. Nothing was changed.")
    }
    input.value = ''
  }

  return (
    <div class="page settings">
      <h1>Settings</h1>
      {!store.persistent && <p role="alert" class="notice">This browser is blocking storage, so progress will be lost when you close the page. Private windows often do this.</p>}

      <h2>Sound</h2>
      <p class="dim">The note range is for naming intervals. Singing uses your voice range.</p>
      <label class="field">
        <span>Starting note</span>
        <select value={s.key ?? 'random'} onChange={(e) => void store.setSettings({ key: e.currentTarget.value === 'random' ? null : Number(e.currentTarget.value) })}>
          <option value="random">Random</option>
          {KEY_NAMES.map((n, i) => <option key={n} value={i}>Always {n}</option>)}
        </select>
      </label>
      <label class="field">
        <span>Lowest note</span>
        <select value={s.low} onChange={(e) => void store.setSettings({ low: Number(e.currentTarget.value) })}>
          {notes.filter((m) => m <= s.high - RANGE_SPAN).map((m) => <option key={m} value={m}>{noteNameOctave(m)}</option>)}
        </select>
      </label>
      <label class="field">
        <span>Highest note</span>
        <select value={s.high} onChange={(e) => void store.setSettings({ high: Number(e.currentTarget.value) })}>
          {notes.filter((m) => m >= s.low + RANGE_SPAN).map((m) => <option key={m} value={m}>{noteNameOctave(m)}</option>)}
        </select>
      </label>
      <label class="field">
        <span>Tempo <small>{s.tempo} bpm</small></span>
        <input type="range" min={40} max={160} step={5} value={s.tempo} onInput={(e) => void store.setSettings({ tempo: Number(e.currentTarget.value) })} />
      </label>

      <h2>Singing</h2>
      <label class="field">
        <span>Your voice</span>
        <select value={s.voice} onChange={(e) => void store.setSettings({ voice: e.currentTarget.value as Voice })}>
          {Object.entries(VOICES).map(([id, v]) => <option key={id} value={id}>{v.name}</option>)}
        </select>
      </label>
      <label class="field">
        <span>Tuning allowed <small>{s.tolerance} cents off</small></span>
        <input type="range" min={10} max={45} step={5} value={s.tolerance} onInput={(e) => void store.setSettings({ tolerance: Number(e.currentTarget.value) })} />
      </label>
      <label class="field">
        <span>Hold for <small>{(s.hold / 1000).toFixed(1)} seconds</small></span>
        <input type="range" min={200} max={2000} step={100} value={s.hold} onInput={(e) => void store.setSettings({ hold: Number(e.currentTarget.value) })} />
      </label>

      <h2>Custom practice</h2>
      <fieldset>
        <legend>Intervals <small>at least two</small></legend>
        <div class="chips">
          {INTERVALS.map((i) => {
            const on = s.intervals.includes(i.id)
            return <button key={i.id} type="button" aria-pressed={on} disabled={on && s.intervals.length <= 2} onClick={() => void store.setSettings({ intervals: toggle(s.intervals, i.id) })}>{i.name}</button>
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend>Played</legend>
        <div class="chips">
          {DIRECTIONS.map((d) => {
            const on = s.directions.includes(d.id)
            return <button key={d.id} type="button" aria-pressed={on} disabled={on && s.directions.length === 1} onClick={() => void store.setSettings({ directions: toggle(s.directions, d.id) })}>{d.name}</button>
          })}
        </div>
        <p class="dim after">Singing always uses one note at a time, so "together" doesn't apply there.</p>
      </fieldset>

      <h2>Display and levels</h2>
      <label class="field check">
        <span>Note names on the keys</span>
        <input type="checkbox" checked={s.keyLabels} onChange={(e) => void store.setSettings({ keyLabels: e.currentTarget.checked })} />
      </label>
      <label class="field check">
        <span>Open every level</span>
        <input type="checkbox" checked={s.unlockAll} onChange={(e) => void store.setSettings({ unlockAll: e.currentTarget.checked })} />
      </label>

      <h2>Install</h2>
      {pwa.canInstall ? (
        <button type="button" class="primary" onClick={() => void pwa.install()}>Install the app</button>
      ) : pwa.installed ? (
        <p>Installed on this device.</p>
      ) : (
        <p>iPhone and iPad: tap Share, then Add to Home Screen. Mac Safari: File, then Add to Dock. Chrome and Edge: use Install in the address bar or menu.</p>
      )}
      <p class="dim">{pwa.offlineReady ? 'Ready to use offline.' : 'Not saved for offline use yet.'}</p>

      <h2>Your data</h2>
      <p>Progress is kept only on this device.</p>
      <div class="row">
        <button type="button" onClick={save}>Save a backup</button>
        <label class="button">Restore a backup<input type="file" accept=".json,application/json" onChange={(e) => void restore(e)} /></label>
        {confirming ? (
          <>
            <button type="button" class="danger" onClick={() => { void store.clearProgress(); setConfirming(false); setMsg('Progress erased.') }}>Erase for good</button>
            <button type="button" onClick={() => setConfirming(false)}>Keep it</button>
          </>
        ) : (
          <button type="button" disabled={!store.log.length} onClick={() => setConfirming(true)}>Erase progress</button>
        )}
      </div>
      <p role="status">{msg}</p>

      <h2>Credits</h2>
      <p class="dim">
        Piano: Salamander Grand Piano V3 by Alexander Holm, <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">CC BY 3.0</a>, converted to MP3 and shortened.
      </p>
    </div>
  )
}
