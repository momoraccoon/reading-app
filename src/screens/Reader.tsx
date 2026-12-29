import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { css, EMOTIONS, type EmotionId } from '../moods'
import { readSelection, renderChapter, type Picked } from '../reader-dom'
import { back, go } from '../router'
import { AMBIENT, playAmbient, setVolume, stopAmbient, toEmbed, useAmbient } from '../sound'
import { getContent, newId, removeMark, saveMark, updateBook, useStore, type Book, type Content, type Mark } from '../store'
import { Icon, Sheet, toast } from '../ui'

type Target = { at?: number; anchor?: string; mark?: string }
type Look = { size: number; theme: 'night' | 'paper' }

function savedLook(): Look {
  try {
    return { size: 19, theme: 'night', ...JSON.parse(localStorage.getItem('look') ?? '{}') }
  } catch {
    return { size: 19, theme: 'night' }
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
  const ambient = useAmbient()

  const scroller = useRef<HTMLDivElement>(null)
  const article = useRef<HTMLElement>(null)
  const target = useRef<Target | null>(opening ? { mark: opening.id } : { at: book.position.at })
  const finished = useRef(false)
  const lastTop = useRef(0)

  const total = useMemo(() => content.chapters.reduce((n, c) => n + c.length, 0), [content])
  const before = useMemo(() => content.chapters.slice(0, chapter).reduce((n, c) => n + c.length, 0), [content, chapter])
  const marks = useMemo(() => bookMarks.filter((m) => m.chapter === chapter), [bookMarks, chapter])
  const edited = marks.find((m) => m.id === editing)

  const where = useCallback(() => {
    const el = scroller.current
    const room = el ? el.scrollHeight - el.clientHeight : 0
    return room > 0 ? Math.min(1, Math.max(0, el!.scrollTop / room)) : 0
  }, [])

  const save = useCallback(() => {
    // Until the saved place is restored, the scroll position means nothing.
    if (finished.current || target.current) return
    const at = where()
    const progress = Math.min(0.99, (before + at * content.chapters[chapter].length) / total)
    void updateBook(book.id, {
      position: { chapter, at },
      ...(book.shelf === 'finished' ? {} : { progress }),
    })
  }, [where, before, content, chapter, total, book.id, book.shelf])

  useEffect(() => {
    void updateBook(book.id, { openedAt: Date.now(), ...(book.shelf === 'want' ? { shelf: 'reading' as const } : {}) })
    // The jump to a passage happens once; reopening should return to the latest place.
    if (markId) go(`/read/${book.id}`, true)
    return stopAmbient
    // Only when the book is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const settle = useCallback(() => {
    const el = scroller.current
    const goal = target.current
    if (!el || !goal) return
    let node: Element | null | undefined
    if (goal.mark) node = article.current?.querySelector(`[data-mark="${CSS.escape(goal.mark)}"]`)
    if (goal.anchor) node = article.current?.querySelector(`[id="${CSS.escape(goal.anchor)}"], [name="${CSS.escape(goal.anchor)}"]`)
    if (node) node.scrollIntoView({ block: goal.mark ? 'center' : 'start' })
    else el.scrollTop = (goal.at ?? 0) * (el.scrollHeight - el.clientHeight)
    lastTop.current = el.scrollTop
  }, [])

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

  const painted = useRef(marks)
  useLayoutEffect(() => {
    if (painted.current === marks) return
    painted.current = marks
    const top = scroller.current!.scrollTop
    renderChapter(article.current!, content.chapters[chapter].html, content.images, marks)
    if (!target.current) scroller.current!.scrollTop = top
  }, [marks, content, chapter])

  useEffect(() => {
    const el = scroller.current!
    let timer = 0
    const onScroll = () => {
      clearTimeout(timer)
      timer = window.setTimeout(save, 350)
      const delta = el.scrollTop - lastTop.current
      if (Math.abs(delta) > 24) {
        if (!target.current) setChrome(delta < 0)
        lastTop.current = el.scrollTop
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
  }, [save])

  useEffect(() => {
    let timer = 0
    const onChange = () => {
      clearTimeout(timer)
      const next = readSelection(article.current!)
      // Tapping a mood clears the selection first on iPhone, so let go of it slowly.
      timer = window.setTimeout(() => {
        setPicked(next)
        if (next) setEditing(null)
      }, next ? 120 : 450)
    }
    document.addEventListener('selectionchange', onChange)
    return () => { clearTimeout(timer); document.removeEventListener('selectionchange', onChange) }
  }, [])

  function open(next: number, goal: Target = { at: 0 }) {
    setPicked(null)
    setEditing(null)
    setChrome(true)
    target.current = goal
    if (next === chapter) {
      settle()
      target.current = null
      save()
    } else setChapter(next)
  }

  function changeLook(patch: Partial<Look>) {
    const at = where()
    const next = { ...savedLook(), ...patch }
    localStorage.setItem('look', JSON.stringify(next))
    setLook(next)
    requestAnimationFrame(() => {
      const el = scroller.current
      if (el) el.scrollTop = at * (el.scrollHeight - el.clientHeight)
    })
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
    if (el.closest('a')) return
    if (!getSelection()?.isCollapsed || picked) return
    const mark = el.closest<HTMLElement>('[data-mark]')?.dataset.mark
    if (mark) setEditing(mark)
    else if (editing) setEditing(null)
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

      <div className="reader-scroll" ref={scroller} tabIndex={-1}>
        <article ref={article} onClick={onTap} />
        <footer className="reader-end">
          {chapter < last ? (
            <button className="button primary" onClick={() => open(chapter + 1)}>Next chapter</button>
          ) : (
            <button className="button primary" onClick={finish}>Finish book</button>
          )}
          {chapter > 0 && <button className="button" onClick={() => open(chapter - 1)}>Previous chapter</button>}
        </footer>
      </div>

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
        <div className="mood-bar" role="group" aria-label="Mark how this feels">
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
