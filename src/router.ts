import { useSyncExternalStore } from 'react'

const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
window.addEventListener('popstate', emit)

export const usePath = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => location.pathname + location.search,
  )

export function go(path: string, replace = false) {
  const depth = (history.state?.depth ?? 0) as number
  if (replace) history.replaceState({ depth }, '', path)
  else history.pushState({ depth: depth + 1 }, '', path)
  emit()
  window.scrollTo(0, 0)
}

export function back(fallback = '/') {
  if (history.state?.depth) history.back()
  else go(fallback, true)
}
