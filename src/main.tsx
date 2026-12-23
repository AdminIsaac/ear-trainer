import { render } from 'preact'
import { useLayoutEffect, useState } from 'preact/hooks'
import { piano } from './audio/piano'
import { EXERCISES, isExercise, unlockedLevel } from './learn/learning'
import { store, useStore } from './store'
import { Home } from './ui/Home'
import { Practice } from './ui/Practice'
import { Progress } from './ui/Progress'
import { Sing } from './ui/Sing'
import { Settings } from './ui/Settings'
import { usePwa } from './ui/pwa'
import './style.css'

function useHash() {
  const [hash, set] = useState(location.hash)
  useLayoutEffect(() => {
    const on = () => {
      set(location.hash)
      scrollTo(0, 0)
    }
    addEventListener('hashchange', on)
    set(location.hash) // it may have changed since the first render
    return () => removeEventListener('hashchange', on)
  }, [])
  return hash.replace(/^#\/?/, '')
}

function App() {
  const route = useHash()
  const pwa = usePwa()
  const { log, settings } = useStore()

  const m = /^practice\/([a-z]+)\/(custom|\d+)$/.exec(route)
  if (m && isExercise(m[1])) {
    const ex = m[1]
    const level = m[2] === 'custom' ? null : Number(m[2])
    const open = settings.unlockAll ? EXERCISES[ex].levels.length : unlockedLevel(log, ex)
    if (level === null || (level >= 1 && level <= open)) {
      return ex === 'intervals' ? <Practice key={route} level={level} /> : <Sing key={route} ex={ex} level={level} />
    }
  }
  const home = m ? m[1] : route

  const tabs = [['', 'Practice'], ['progress', 'Progress'], ['settings', 'Settings']]
  return (
    <>
      <main>{route === 'progress' ? <Progress /> : route === 'settings' ? <Settings /> : <Home ex={isExercise(home) ? home : 'intervals'} />}</main>
      {pwa.updateReady && (
        <div class="update" role="status">
          A new version is ready. <button type="button" onClick={() => void pwa.applyUpdate()}>Reload</button>
        </div>
      )}
      <nav class="tabs" aria-label="Main">
        {tabs.map(([path, name]) => (
          <a key={path} href={`#/${path}`} aria-current={route === path || (path === '' && route !== 'progress' && route !== 'settings') ? 'page' : undefined}>{name}</a>
        ))}
      </nav>
    </>
  )
}

void piano.load()
void store.init().then(() => render(<App />, document.getElementById('app')!))
