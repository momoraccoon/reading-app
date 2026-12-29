import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { css, EMOTIONS, type EmotionId } from '../moods'
import { firstVisible, readSelection, rectOf, renderChapter, type Picked } from '../reader-dom'
import { back, go } from '../router'
import { AMBIENT, playAmbient, setVolume, stopAmbient, toEmbed, useAmbient } from '../sound'
import { getContent, newId, removeMark, saveMark, updateBook, useStore, type Book, type Content, type Mark } from '../store'
import { Icon, Segmented, Sheet, toast } from '../ui'

type Target = { at?: number; char?: number; anchor?: string; mark?: string }
type Look = { size: number; theme: 'night' | 'paper'; mode: 'pages' | 'scroll' }
const DEFAULT_LOOK: Look = { size: 19, theme: 'night', mode: 'pages' }
/** When scrolling, where the current line sits: just under the top bar. */
const LINE_TOP = 64

function savedLook(): Look {
  try {
    return { ...DEFAULT_LOOK, ...JSON.parse(localStorage.getItem('look') ?? '{}') }
  } catch {
    return DEFAULT_LOOK
  }
}

export function Reader({ book, markId }: { book: Book; markId: string | null }) {
  const [content, setContent] = useState<Content | null | undefined>()
  useEffect(() => {
    void getContent(book.id).then((c) => setContent(c ?? null))
  }, [book.id])
  if (content === null) {
    return (
      <main className="page padded empty">
        <p>This book has no file yet.</p>
        <button className="button" onClick={() => go(`/book/${book.id}`, true)}>Add the EPUB</button>
      </main>
    )
  }
  return content ? <Pages book={book} content={content} markId={markId} /> : null
}

function Pages({ book, content, markId }: { book: Book; content: Content; markId: string | null }) {
  const store = useStore()
  const bookMarks = useMemo(() => store.marks.filter((m) => m.bookId === book.id), [store.marks, book.id])
  const opening = bookMarks.find((m) => m.id === markId)
  const last = content.chapters.length - 1
  const [chapter, setChapter] = useState(Math.min(opening?.chapter ?? book.position.chapter, last))
  const [look, setLook] = useState(savedLook)
  const [chrome, setChrome] = useState(true)
  const [sheet, setSheet] = useState<'contents' | 'look' | 'music' | null>(null)
  const [picked, setPicked] = useState<Picked | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [returnTo, setReturnTo] = useState<{ chapter: number; at: number } | null>(null)
  const [playerOpen, setPlayerOpen] = useState(false)
  const [shown, setShown] = useState({ page: 1, of: 1 })
  const [barOnTop, setBarOnTop] = useState(false)
  const paged = look.mode === 'pages'
  const ambient = useAmbient()

  const scroller = useRef<HTMLDivElement>(null)
  const flow = useRef<HTMLDivElement>(null)
  const snaps = useRef<HTMLDivElement>(null)
  const article = useRef<HTMLElement>(null)
  const page = useRef(0)
  const pages = useRef(1)
  const turning = useRef(0)
  const landing = useRef(0)
  const anchor = useRef<number | null>(null)
  const placedAt = useRef(0)
  const touch = useRef<{ x: number; y: number; page: number } | null>(null)
  const target = useRef<Target | null>(opening ? { mark: opening.id } : { at: book.position.at, char: book.position.char })
  const finished = useRef(false)
  const lastSpot = useRef(0)

  const total = useMemo(() => content.chapters.reduce((n, c) => n + c.length, 0), [content])
  const before = useMemo(() => content.chapters.slice(0, chapter).reduce((n, c) => n + c.length, 0), [content, chapter])
  const marks = useMemo(() => bookMarks.filter((m) => m.chapter === chapter), [bookMarks, chapter])
  const edited = marks.find((m) => m.id === editing)

  /** Lays the chapter out as pages (when paged) and returns how many there are. */
  const measure = useCallback(() => {
    const el = scroller.current!
    const box = flow.current!
    if (!paged) {
      box.removeAttribute('style')
      snaps.current!.replaceChildren()
      return 1
    }
    const width = el.clientWidth
    const { paddingTop, paddingBottom } = getComputedStyle(el)
    const height = el.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom)
    const side = Math.max(24, Math.round((width - 640) / 2))
    box.style.cssText = `height:${height}px;margin:0 ${side}px;column-width:${width - side * 2}px;column-gap:${side * 2}px;--page-height:${height}px`
    const count = Math.max(1, Math.round((box.scrollWidth + side * 2) / width))
    // Invisible stops, one per page, that a swipe settles on.
    snaps.current!.replaceChildren(...Array.from({ length: count }, (_, n) => {
      const stop = document.createElement('i')
      stop.style.cssText = `left:${n * width}px;width:${width}px`
      return stop
    }))
    pages.current = count
    return count
  }, [paged])

  const showPage = useCallback(() => {
    const next = { page: page.current + 1, of: pages.current }
    setShown((s) => (s.page === next.page && s.of === next.of ? s : next))
  }, [])

  const where = useCallback(() => {
    const el = scroller.current
    if (!el) return 0
    if (paged) return pages.current > 1 ? page.current / (pages.current - 1) : 0
    const room = el.scrollHeight - el.clientHeight
    return room > 0 ? Math.min(1, Math.max(0, el.scrollTop / room)) : 0
  }, [paged])

  const visibleChar = useCallback(() => {
    const box = scroller.current!.getBoundingClientRect()
    return firstVisible(article.current!, paged ? (r) => r.left < box.left : (r) => r.bottom <= box.top + LINE_TOP)
  }, [paged])

  const stopTurning = useCallback(() => {
    cancelAnimationFrame(turning.current)
    clearTimeout(landing.current)
    turning.current = 0
    scroller.current?.style.removeProperty('scroll-snap-type')
  }, [])
  useEffect(() => stopTurning, [stopTurning])

  /** Moves to a place without animation. */
  const place = useCallback((goal: Target) => {
    stopTurning()
    const el = scroller.current!
    const count = measure()
    const box = el.getBoundingClientRect()
    let node: Element | null | undefined
    if (goal.mark) node = article.current?.querySelector(`[data-mark="${CSS.escape(goal.mark)}"]`)
    if (goal.anchor) node = article.current?.querySelector(`[id="${CSS.escape(goal.anchor)}"], [name="${CSS.escape(goal.anchor)}"]`)
    const rect = node ? (node.getClientRects()[0] ?? node.getBoundingClientRect())
      : goal.char && goal.at !== 0 ? rectOf(article.current!, goal.char) : null
    if (paged) {
      const wanted = rect ? Math.floor((rect.left - box.left + el.scrollLeft) / el.clientWidth) : Math.round((goal.at ?? 0) * (count - 1))
      page.current = Math.min(count - 1, Math.max(0, wanted))
      el.scrollTo({ left: page.current * el.clientWidth, top: 0, behavior: 'instant' })
    } else {
      const lead = goal.mark ? el.clientHeight / 3 : LINE_TOP
      el.scrollTo({ left: 0, top: rect ? el.scrollTop + rect.top - box.top - lead : (goal.at ?? 0) * (el.scrollHeight - el.clientHeight), behavior: 'instant' })
    }
    lastSpot.current = placedAt.current = paged ? el.scrollLeft : el.scrollTop
    anchor.current = rect && goal.char ? goal.char : visibleChar()
    showPage()
  }, [measure, paged, showPage, stopTurning, visibleChar])

  const save = useCallback(() => {
    // Until the saved place is restored, the scroll position means nothing.
    if (finished.current || target.current || !scroller.current) return
    const spot = paged ? scroller.current.scrollLeft : scroller.current.scrollTop
    // Keep the exact character unless the reader really moved, so resizing never drifts.
    if (Math.abs(spot - placedAt.current) > 2) {
      anchor.current = visibleChar()
      placedAt.current = spot
    }
    const at = where()
    const progress = Math.min(0.99, (before + at * content.chapters[chapter].length) / total)
    void updateBook(book.id, {
      position: { chapter, at, char: anchor.current ?? undefined },
      ...(book.shelf === 'finished' ? {} : { progress }),
    })
  }, [where, visibleChar, paged, before, content, chapter, total, book.id, book.shelf])

  useEffect(() => {
    void updateBook(book.id, { openedAt: Date.now(), ...(book.shelf === 'want' ? { shelf: 'reading' as const } : {}) })
    // The jump to a passage happens once; reopening should return to the latest place.
    if (markId) go(`/read/${book.id}`, true)
    return stopAmbient
    // Only when the book is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const settle = useCallback(() => {
    if (target.current) place(target.current)
  }, [place])

  // Show the chapter, then go to the saved place once fonts and pictures have their size.
  useLayoutEffect(() => {
    const root = article.current!
    renderChapter(root, content.chapters[chapter].html, content.images, marks)
    settle()
    let live = true
    const pictures = Array.from(root.querySelectorAll('img'), (i) => i.decode().catch(() => {}))
    void Promise.all([document.fonts.ready, ...pictures]).then(() => {
      if (!live || !target.current) return
      settle()
      target.current = null
      save()
    })
    return () => { live = false }
    // Marks are repainted by the effect below, without moving the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, chapter])

  const laidOut = useRef<Look | null>(null)
  const painted = useRef(marks)
  useLayoutEffect(() => {
    if (painted.current === marks) return
    painted.current = marks
    const { scrollTop, scrollLeft } = scroller.current!
    renderChapter(article.current!, content.chapters[chapter].html, content.images, marks)
    if (!target.current) scroller.current!.scrollTo({ top: scrollTop, left: scrollLeft, behavior: 'instant' })
  }, [marks, content, chapter])

  useEffect(() => {
    const el = scroller.current!
    let timer = 0
    const onScroll = () => {
      clearTimeout(timer)
      timer = window.setTimeout(save, 350)
      const spot = paged ? el.scrollLeft : el.scrollTop
      if (paged && !turning.current) {
        page.current = Math.min(pages.current - 1, Math.max(0, Math.round(spot / el.clientWidth)))
        showPage()
      }
      const delta = spot - lastSpot.current
      if (Math.abs(delta) > 24) {
        if (!target.current) setChrome(!paged && delta < 0)
        lastSpot.current = spot
      }
    }
    const flush = () => document.visibilityState === 'hidden' && save()
    el.addEventListener('scroll', onScroll, { passive: true })
    document.addEventListener('visibilitychange', flush)
    window.addEventListener('pagehide', save)
    return () => {
      clearTimeout(timer)
      el.removeEventListener('scroll', onScroll)
      document.removeEventListener('visibilitychange', flush)
      window.removeEventListener('pagehide', save)
    }
  }, [save, paged, showPage])

  // New text size, reading mode, rotation or the music player: same words, new layout.
  useLayoutEffect(() => {
    const again = () => place(target.current ?? { char: anchor.current ?? undefined, at: anchor.current === null ? where() : undefined })
    let size = ''
    const observer = new ResizeObserver(([entry]) => {
      const next = `${Math.round(entry.contentRect.width)}x${Math.round(entry.contentRect.height)}`
      if (size && size !== next) again()
      size = next
    })
    observer.observe(scroller.current!)
    if (laidOut.current && laidOut.current !== look) again()
    laidOut.current = look
    return () => observer.disconnect()
  }, [look, place, where])

  useEffect(() => {
    let timer = 0
    const onChange = () => {
      clearTimeout(timer)
      const next = readSelection(article.current!)
      // Tapping a mood clears the selection first on iPhone, so let go of it slowly.
      timer = window.setTimeout(() => {
        setPicked(next)
        if (next) {
          setEditing(null)
          keepInView(getSelection()!.getRangeAt(0).getBoundingClientRect())
        }
      }, next ? 120 : 450)
    }
    document.addEventListener('selectionchange', onChange)
    return () => { clearTimeout(timer); document.removeEventListener('selectionchange', onChange) }
  }, [])

  /** The mood bar moves up when it would cover the words being marked. */
  function keepInView(rect: DOMRect) {
    setBarOnTop(rect.bottom > window.innerHeight - 190 && rect.top > 200)
  }

  function turn(by: 1 | -1) {
    const el = scroller.current!
    const next = page.current + by
    if (next < 0) {
      if (chapter > 0) open(chapter - 1, { at: 1 })
    } else if (next >= pages.current) {
      if (chapter < last) open(chapter + 1)
    } else {
      page.current = next
      showPage()
      stopTurning()
      const from = el.scrollLeft
      const to = next * el.clientWidth
      const time = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 280
      const start = performance.now()
      el.style.scrollSnapType = 'none'
      const step = (now: number) => {
        const t = time ? Math.min(1, Math.max(0, (now - start) / time)) : 1
        el.scrollLeft = from + (to - from) * (1 - (1 - t) ** 3)
        if (t < 1) turning.current = requestAnimationFrame(step)
        else stopTurning()
      }
      turning.current = requestAnimationFrame(step)
      // The browser may skip animation frames; the page still has to arrive.
      landing.current = window.setTimeout(() => {
        el.scrollLeft = to
        stopTurning()
      }, time + 120)
    }
  }

  // Within a chapter the page follows the finger by itself; past its first or last page we change chapter.
  function onTouchEnd(e: React.TouchEvent) {
    const from = touch.current
    touch.current = null
    if (!paged || !from || !getSelection()?.isCollapsed || marking) return
    const dx = e.changedTouches[0].clientX - from.x
    const dy = e.changedTouches[0].clientY - from.y
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.5) return
    if (dx < 0 && from.page === pages.current - 1) turn(1)
    if (dx > 0 && from.page === 0) turn(-1)
  }

  useEffect(() => {
    if (!paged || sheet) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      const by = ['ArrowRight', 'PageDown'].includes(e.key) ? 1 : ['ArrowLeft', 'PageUp'].includes(e.key) ? -1 : 0
      if (!by) return
      e.preventDefault()
      turn(by)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function open(next: number, goal: Target = { at: 0 }) {
    setPicked(null)
    setEditing(null)
    setChrome(true)
    target.current = goal
    if (next === chapter) {
      settle()
      placedAt.current = -9
      target.current = null
      save()
    } else setChapter(next)
  }

  function changeLook(patch: Partial<Look>) {
    const next = { ...savedLook(), ...patch }
    localStorage.setItem('look', JSON.stringify(next))
    setLook(next)
  }

  function onTap(e: React.MouseEvent) {
    const el = e.target as HTMLElement
    const jump = el.closest<HTMLElement>('[data-goto]')?.dataset.goto
    if (jump) {
      const [to, anchor] = [jump.slice(0, jump.indexOf('#')), jump.slice(jump.indexOf('#') + 1)]
      setReturnTo({ chapter, at: where() })
      open(Number(to), anchor ? { anchor } : { at: 0 })
      return
    }
    if (el.closest('a, button')) return
    if (!getSelection()?.isCollapsed || picked) return
    const mark = el.closest<HTMLElement>('[data-mark]')?.dataset.mark
    if (mark) {
      keepInView(el.getBoundingClientRect())
      setEditing(mark)
      return
    }
    if (editing) return setEditing(null)
    const x = e.clientX / window.innerWidth
    if (paged && x < 0.25) turn(-1)
    else if (paged && x > 0.75) turn(1)
    else setChrome((c) => !c)
  }

  function choose(id: EmotionId) {
    if (edited) {
      void saveMark({ ...edited, emotion: id })
      setEditing(null)
      return
    }
    if (!picked) return
    const mark: Mark = { id: newId(), bookId: book.id, emotion: id, chapter, createdAt: Date.now(), ...picked }
    void saveMark(mark)
    getSelection()?.removeAllRanges()
    setPicked(null)
    toast(`Marked as ${EMOTIONS.find((x) => x.id === id)!.name.toLowerCase()}`, { label: 'Mood map', run: () => go(`/moods/${book.id}`) })
  }

  function finish() {
    finished.current = true
    void updateBook(book.id, { shelf: 'finished', progress: 1, position: { chapter: 0, at: 0 } })
    go(`/moods/${book.id}`, true)
  }

  const embed = book.music ? toEmbed(book.music) : null
  const marking = picked || edited

  return (
    <div className={`reader ${look.theme}`} style={{ '--size': `${look.size}px` } as React.CSSProperties}>
      <header className="reader-top" data-shown={chrome || undefined} inert={!chrome}>
        <button className="icon" onClick={() => { save(); back(`/book/${book.id}`) }} aria-label="Close book"><Icon name="back" /></button>
        <span className="reader-title">{content.chapters[chapter].title}</span>
        <button className="icon" onClick={() => setSheet('contents')} aria-label="Contents"><Icon name="contents" /></button>
        <button className="icon aa" onClick={() => setSheet('look')} aria-label="Text size and colour">Aa</button>
        <button className={`icon ${ambient.playing || playerOpen ? 'on' : ''}`} onClick={() => setSheet('music')} aria-label="Music"><Icon name="music" /></button>
      </header>

      <div className={`reader-scroll ${paged ? 'paged' : ''}`} ref={scroller} tabIndex={-1} onClick={onTap}
        onTouchStart={(e) => { stopTurning(); touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, page: page.current } : null }}
        onTouchEnd={onTouchEnd}>
        <div ref={flow} className="flow">
        <article ref={article} />
        {(!paged || chapter === last) && <footer className="reader-end">
          {chapter < last ? (
            <button className="button primary" onClick={() => open(chapter + 1)}>Next chapter</button>
          ) : (
            <button className="button primary" onClick={finish}>Finish book</button>
          )}
          {!paged && chapter > 0 && <button className="button" onClick={() => open(chapter - 1)}>Previous chapter</button>}
        </footer>}
        </div>
        <div ref={snaps} className="snaps" aria-hidden="true" />
      </div>
      {paged && <p className="page-number">{shown.page} of {shown.of}<span> in this chapter</span></p>}

      {returnTo && (
        <button className="return" onClick={() => { open(returnTo.chapter, { at: returnTo.at }); setReturnTo(null) }}>
          Back to where you were
        </button>
      )}

      {embed && playerOpen && (
        <div className="player">
          <iframe src={embed.src} height={embed.height} title={`${embed.service} player`}
            allow="autoplay; encrypted-media; fullscreen" referrerPolicy="strict-origin-when-cross-origin" />
          <button className="icon" onClick={() => setPlayerOpen(false)} aria-label="Stop and close player"><Icon name="close" size={18} /></button>
        </div>
      )}

      {marking && (
        <div className={`mood-bar ${barOnTop ? 'on-top' : ''}`} role="group" aria-label="Mark how this feels">
          <p>{edited ? 'Change this mark' : 'How does this feel?'}</p>
          <div className="mood-choices">
            {EMOTIONS.map((e) => (
              <button key={e.id} aria-pressed={edited?.emotion === e.id} onPointerDown={(ev) => ev.preventDefault()} onClick={() => choose(e.id)}>
                <span className="dot" style={{ background: `radial-gradient(circle at 35% 30%, ${css(e.color)}, ${css(e.deep)})` }} />
                {e.name}
              </button>
            ))}
          </div>
          {edited && (
            <div className="mood-edit">
              <button onClick={() => { void removeMark(edited.id); setEditing(null) }}>Remove mark</button>
              <button onClick={() => setEditing(null)}>Cancel</button>
            </div>
          )}
        </div>
      )}

      {sheet === 'contents' && (
        <Sheet title="Contents" onClose={() => setSheet(null)}>
          <ul className="actions">
            <li><button className="accent" onClick={() => go(`/moods/${book.id}`)}>Mood map<Icon name="next" size={18} /></button></li>
            {content.toc.map((t, i) => (
              <li key={i}>
                <button aria-current={t.chapter === chapter ? 'true' : undefined} onClick={() => { setSheet(null); open(t.chapter, t.anchor ? { anchor: t.anchor } : { at: 0 }) }}>{t.label}</button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {sheet === 'look' && (
        <Sheet title="Text" onClose={() => setSheet(null)}>
          <div className="stack">
            <Segmented label="Reading mode" value={look.mode} onChange={(mode) => changeLook({ mode })}
              options={[['pages', 'Pages'], ['scroll', 'Scroll']]} />
            <div className="stepper">
              <button className="button" disabled={look.size <= 15} onClick={() => changeLook({ size: look.size - 2 })} aria-label="Smaller text"><span style={{ fontSize: 15 }}>A</span></button>
              <button className="button" disabled={look.size >= 31} onClick={() => changeLook({ size: look.size + 2 })} aria-label="Larger text"><span style={{ fontSize: 24 }}>A</span></button>
            </div>
            <div className="segmented" role="group" aria-label="Page colour">
              <button aria-pressed={look.theme === 'night'} onClick={() => changeLook({ theme: 'night' })}>Night</button>
              <button aria-pressed={look.theme === 'paper'} onClick={() => changeLook({ theme: 'paper' })}>Paper</button>
            </div>
          </div>
        </Sheet>
      )}
      {sheet === 'music' && (
        <MusicSheet book={book} onClose={() => setSheet(null)} playerOpen={playerOpen}
          onPlayer={(on) => { setPlayerOpen(on); if (on) { stopAmbient(); setSheet(null) } }} />
      )}
    </div>
  )
}

function MusicSheet({ book, playerOpen, onPlayer, onClose }: {
  book: Book; playerOpen: boolean; onPlayer: (open: boolean) => void; onClose: () => void
}) {
  const ambient = useAmbient()
  const saved = book.music ?? ''
  const [link, setLink] = useState(saved)
  const [error, setError] = useState('')
  const service = saved && toEmbed(saved)?.service
  const query = encodeURIComponent(`${book.title} soundtrack`)

  return (
    <Sheet title="Music" onClose={onClose}>
      <div className="stack">
        <h3 className="label">Soundtrack for this book</h3>
        {service && !playerOpen && (
          <button className="button primary" onClick={() => onPlayer(true)}>Open {service} player</button>
        )}
        <form className="stack" onSubmit={(e) => {
          e.preventDefault()
          const url = link.trim()
          if (!toEmbed(url)) return setError('Paste a link to a song, album, playlist or video from YouTube, Spotify or Apple Music.')
          setError('')
          void updateBook(book.id, { music: url })
          onPlayer(true)
        }}>
          <label className="field">Link from YouTube, Spotify or Apple Music
            <input type="url" inputMode="url" placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          {link.trim() !== saved && link.trim() && <button className="button primary">Save and open</button>}
        </form>
        <p className="find">Find one on{' '}
          <a href={`https://www.youtube.com/results?search_query=${query}`} target="_blank" rel="noreferrer">YouTube</a> or{' '}
          <a href={`https://open.spotify.com/search/${query}`} target="_blank" rel="noreferrer">Spotify</a>
        </p>
        <h3 className="label">Ambient sound</h3>
        <div className="ambient">
          {AMBIENT.map((a) => (
            <button key={a.id} aria-pressed={ambient.playing === a.id} onClick={() => {
              if (ambient.playing === a.id) return stopAmbient()
              onPlayer(false)
              playAmbient(a.id)
            }}>{a.name}</button>
          ))}
        </div>
        {ambient.playing && (
          <label className="field">Volume
            <input type="range" min="0.05" max="1" step="0.05" value={ambient.volume} onChange={(e) => setVolume(Number(e.target.value))} />
          </label>
        )}
      </div>
    </Sheet>
  )
}
