import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { blobUrl } from './images'
import { layoutMoods, MAP, paintMoods, type Blob2 } from './moods'
import { back, go } from './router'
import type { Book, Mark } from './store'

const PATHS = {
  home: 'M2.5 17h19M7 17a5 5 0 0 1 10 0M12 7.5V9M5.6 10.6l1 1M18.4 10.6l-1 1',
  library: 'M5 4v16M9 4v16M13 4v16M16.2 4.6l4 15',
  moods: 'M9 15.5a5.5 5.5 0 1 1 0-11 5.5 5.5 0 0 1 0 11ZM16.5 20a4 4 0 1 1 0-8 4 4 0 0 1 0 8Z',
  clubs: 'M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11ZM3 19.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 5.2a3 3 0 0 1 0 5.6M17.5 14.3c2.1.7 3.5 2.6 3.5 5.2',
  plus: 'M12 5v14M5 12h14',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6L6 18',
  contents: 'M4 7h16M4 12h16M4 17h10',
  music: 'M9 17.5V6l10-2v11.5M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  search: 'M11 17a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM15.5 15.5L20 20',
  check: 'M5 12.5l4.5 4.5L19 7.5',
}
export function Icon({ name, size = 22 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}

const SCENES = [
  ['#12292c', '#7fb5ae', '#0a1719'],
  ['#4a4d4b', '#a9aca6', '#262827'],
  ['#c9b48c', '#f1e4c4', '#7d6a48'],
  ['#4a2118', '#d98a5b', '#241009'],
  ['#232842', '#a7aed0', '#12152a'],
]
/** A quiet horizon for books that have no cover yet. */
export function Horizon({ seed }: { seed: string }) {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const [sky, sun, ground] = SCENES[h % SCENES.length]
  const x = 38 + ((h >> 4) % 25)
  return (
    <svg className="horizon" viewBox="0 0 100 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="100" height="150" fill={sky} />
      <circle cx={x} cy="94" r="27" fill={sun} />
      <rect y="94" width="100" height="56" fill={ground} />
    </svg>
  )
}

export function Cover({ book }: { book: Pick<Book, 'title' | 'cover'> }) {
  return (
    <div className="cover">
      {book.cover ? <img src={blobUrl(book.cover.image)} alt="" /> : <Horizon seed={book.title} />}
    </div>
  )
}

export function Progress({ value, title }: { value: number; title: string }) {
  const percent = Math.round(value * 100)
  return (
    <div className="progress" role="progressbar" aria-label={`Progress in ${title}`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
      <span className="track"><span style={{ width: `${percent}%` }} /></span>
      <span className="percent">{percent}%</span>
    </div>
  )
}

/**
 * Holds the page still while a sheet is open. On iPhone a drag on the sheet can
 * otherwise scroll the page behind it, and take the sheet off the screen.
 */
function lockPage() {
  const y = window.scrollY
  const place = location.hash
  const { style } = document.body
  style.position = 'fixed'
  style.top = `${-y}px`
  style.width = '100%'
  window.scrollTo(0, 0)
  return () => {
    style.position = style.top = style.width = ''
    window.scrollTo(0, location.hash === place ? y : 0)
  }
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    const unlock = lockPage()
    dialog.showModal()
    dialog.focus({ preventScroll: true })
    return () => {
      dialog.close()
      unlock()
    }
  }, [])
  return (
    <dialog ref={ref} className="sheet" tabIndex={-1} aria-label={title}
      onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); onClose() } }}
      onClick={(e) => e.target === ref.current && onClose()}>
      <div className="sheet-body">
        <header>
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Top({ title, fallback = '/', children }: { title?: string; fallback?: string; children?: ReactNode }) {
  return (
    <header className="top">
      <button className="icon" onClick={() => back(fallback)} aria-label="Back"><Icon name="back" /></button>
      <span className="label">{title}</span>
      <span className="top-end">{children}</span>
    </header>
  )
}

export function Link({ to, className, children, ...rest }: { to: string; className?: string; children: ReactNode; 'aria-label'?: string; 'aria-current'?: 'page' }) {
  return (
    <a href={'#' + to} className={className} {...rest} onClick={(e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return
      e.preventDefault()
      go(to)
    }}>{children}</a>
  )
}

const TABS = [
  ['/', 'Home', 'home'],
  ['/library', 'Library', 'library'],
  ['/moods', 'Moods', 'moods'],
  ['/clubs', 'Clubs', 'clubs'],
] as const
export function Tabs({ path }: { path: string }) {
  return (
    <nav className="tabs">
      {TABS.map(([to, name, icon]) => (
        <Link key={to} to={to} aria-current={path === to ? 'page' : undefined}>
          <Icon name={icon} />{name}
        </Link>
      ))}
    </nav>
  )
}

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([id, name]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>
      ))}
    </div>
  )
}

export function FilePick({ accept, className, onFile, children }: {
  accept: string; className: string; onFile: (f: File) => void; children: ReactNode
}) {
  return (
    <label className={className}>
      <input type="file" accept={accept} className="hidden-input" onChange={(e) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (file) onFile(file)
      }} />
      {children}
    </label>
  )
}

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
export function MoodCanvas({ blobs, animated }: { blobs: Blob2[]; animated?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const width = animated ? 110 : 56
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!
    paintMoods(ctx, blobs, 0)
    if (!animated || reducedMotion.matches) return
    let frame = 0
    let last = 0
    const start = performance.now()
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      if (now - last < 40) return
      last = now
      paintMoods(ctx, blobs, (now - start) / 1000)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [blobs, animated])
  return <canvas ref={ref} width={width} height={Math.round((width * MAP.h) / MAP.w)} className="mood-canvas" aria-hidden="true" />
}
export function MoodThumb({ marks }: { marks: Mark[] }) {
  const [blobs] = useState(() => layoutMoods(marks))
  return <MoodCanvas blobs={blobs} />
}

type ToastState = { text: string; action?: { label: string; run: () => void } } | null
let toastState: ToastState = null
let toastTimer = 0
const toastListeners = new Set<() => void>()
function setToast(next: ToastState) {
  toastState = next
  toastListeners.forEach((l) => l())
}
export function toast(text: string, action?: { label: string; run: () => void }) {
  clearTimeout(toastTimer)
  setToast({ text, action })
  toastTimer = window.setTimeout(() => setToast(null), action ? 6000 : 3200)
}
export function Toast() {
  const state = useSyncExternalStore((l) => (toastListeners.add(l), () => toastListeners.delete(l)), () => toastState)
  return (
    <div className="toast-area" role="status">
      {state && (
        <div className="toast">
          <span>{state.text}</span>
          {state.action && <button onClick={() => { setToast(null); state.action!.run() }}>{state.action.label}</button>}
        </div>
      )}
    </div>
  )
}

export const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.')
