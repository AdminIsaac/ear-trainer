import { useEffect, useState } from 'preact/hooks'
import { registerSW } from 'virtual:pwa-register'

interface InstallEvent extends Event {
  prompt(): Promise<void>
}

let installEvent: InstallEvent | null = null
let offlineReady = false
let updateReady = false
let installed = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

const applyUpdate = registerSW({
  onOfflineReady: () => ((offlineReady = true), emit()),
  onNeedRefresh: () => ((updateReady = true), emit()),
})
if (navigator.serviceWorker?.controller) offlineReady = true

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  installEvent = e as InstallEvent
  emit()
})
window.addEventListener('appinstalled', () => {
  installed = true
  installEvent = null
  emit()
})

export function usePwa() {
  const [, tick] = useState(0)
  useEffect(() => {
    const l = () => tick((n) => n + 1)
    listeners.add(l)
    return () => void listeners.delete(l)
  }, [])
  return {
    installed,
    offlineReady,
    updateReady,
    canInstall: installEvent !== null,
    applyUpdate: () => applyUpdate(true),
    install: async () => {
      const e = installEvent
      installEvent = null
      await e?.prompt()
      emit()
    },
  }
}
