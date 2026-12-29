import { useEffect, useState } from 'react'
import { ApiError, call, formatDay, formatTime, type ClubView } from '../api'
import { coverForInvite } from '../images'
import { go } from '../router'
import { newId, removeClub, saveClub, useStore, type Book, type ClubEvent } from '../store'
import { Cover, errorText, Icon, Link, Sheet, toast, Top } from '../ui'

const HOURS = 3_600_000
const going = (n: number) => (n === 0 ? 'No replies yet' : `${n} ${n === 1 ? 'friend' : 'friends'} going`)

/** Brings the number of guests up to date; keeps the last known number when offline. */
function useFreshCount(clubs: ClubEvent[]) {
  const ids = clubs.map((c) => c.id).join()
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      for (const club of clubs) {
        call<ClubView>(`/${club.id}`)
          .then((v) => (v.guests === club.guests ? undefined : saveClub({ ...club, guests: v.guests })))
          .catch(() => {})
      }
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids])
}

export function Clubs() {
  const { clubs, books } = useStore()
  useFreshCount(clubs)
  const over = (c: ClubEvent) => +new Date(c.startsAt) + 3 * HOURS < Date.now()
  const sorted = [...clubs].sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  const groups = [
    { name: 'Coming up', list: sorted.filter((c) => !over(c)) },
    { name: 'Past', list: sorted.filter(over).reverse() },
  ]
  return (
    <main className="page padded">
      <div className="page-head">
        <h1>Book clubs</h1>
        {clubs.length > 0 && <button className="icon" onClick={() => go('/clubs/new')} aria-label="Plan a book club"><Icon name="plus" /></button>}
      </div>
      {!clubs.length && (
        <div className="empty">
          <p>Pick a book, a date and a call link, then send the invite to your friends.</p>
          <button className="button primary" onClick={() => go('/clubs/new')}>Plan a book club</button>
        </div>
      )}
      {groups.filter((g) => g.list.length).map((g) => (
        <section key={g.name} className="group">
          <h2 className="label">{g.name}</h2>
          <ul className="rows">
            {g.list.map((c) => {
              const book = books.find((b) => b.id === c.bookId)
              return (
                <li key={c.id}>
                  <Link to={`/clubs/${c.id}`} className="row">
                    <Cover book={book ?? { title: c.title }} />
                    <div>
                      <h3>{c.title}</h3>
                      <p className="quiet">{formatDay(c.startsAt)}, {formatTime(c.startsAt)}</p>
                      <p className="accent">{going(c.guests)}</p>
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </main>
  )
}

export function ClubPage({ club }: { club: ClubEvent }) {
  const { books } = useStore()
  const book = books.find((b) => b.id === club.bookId)
  const [cancelling, setCancelling] = useState(false)
  const [busy, setBusy] = useState(false)
  useFreshCount([club])
  const url = `${location.origin}/c/${club.id}`

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: club.title, url })
        return
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      toast('Invite link copied')
    } catch {
      toast('Could not copy. Press and hold the link below the button.')
    }
  }

  async function cancel() {
    setBusy(true)
    try {
      await call(`/${club.id}`, { method: 'DELETE', key: club.key })
      go('/clubs', true)
      await removeClub(club.id)
    } catch (e) {
      setBusy(false)
      setCancelling(false)
      toast(errorText(e))
    }
  }

  return (
    <main className="page padded">
      <Top fallback="/clubs" />
      <div className="book-head">
        <Cover book={book ?? { title: club.title }} />
        <h1>{club.title}</h1>
        <p>{formatDay(club.startsAt)}<br />{formatTime(club.startsAt)}</p>
        <p className="accent" role="status">{going(club.guests)}</p>
      </div>
      <button className="button primary" onClick={share}>Send the invite</button>
      <p className="invite-url">{url}</p>
      <ul className="actions">
        <li><a href={club.link} target="_blank" rel="noopener noreferrer">Join the call<Icon name="next" size={18} /></a></li>
        <li><button onClick={() => go(`/clubs/${club.id}/edit`)}>Edit details<Icon name="next" size={18} /></button></li>
        <li><button className="danger" onClick={() => setCancelling(true)}>Cancel this club</button></li>
      </ul>
      {cancelling && (
        <Sheet title="Cancel this club?" onClose={() => setCancelling(false)}>
          <div className="stack">
            <p className="quiet">The invite link will stop working. Friends are not notified, so let them know.</p>
            <button className="button danger" disabled={busy} onClick={cancel}>Cancel this club</button>
            <button className="button" onClick={() => setCancelling(false)}>Keep it</button>
          </div>
        </Sheet>
      )}
    </main>
  )
}

const pad = (n: number) => String(n).padStart(2, '0')
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function ClubForm({ club, bookId }: { club?: ClubEvent; bookId: string | null }) {
  const { books } = useStore()
  const options = [...books].sort((a, b) => b.openedAt - a.openedAt)
  const first = options.find((b) => b.id === (club?.bookId ?? bookId)) ?? options[0]
  const suggest = (b?: Book) => (b ? `Discussing ${b.title}` : '')
  const starts = club ? new Date(club.startsAt) : null
  const [book, setBook] = useState<Book | undefined>(first)
  const [title, setTitle] = useState(club?.title ?? suggest(first))
  const [date, setDate] = useState(starts ? localDay(starts) : '')
  const [time, setTime] = useState(starts ? `${pad(starts.getHours())}:${pad(starts.getMinutes())}` : '19:00')
  const [link, setLink] = useState(club?.link ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    setError('')
    setBusy(true)
    try {
      const startsAt = new Date(`${date}T${time}`)
      if (isNaN(+startsAt)) throw new Error('Choose a date and time.')
      const typed = link.trim()
      const callLink = /^[a-z]+:\/\//i.test(typed) ? typed : `https://${typed}`
      const key = club?.key ?? newId()
      const { id } = await call<{ id: string }>(club ? `/${club.id}` : '', {
        method: club ? 'PUT' : 'POST',
        key,
        body: {
          title: title.trim(), bookTitle: book?.title ?? '', bookAuthor: book?.author ?? '',
          startsAt: startsAt.toISOString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          link: callLink, cover: book?.cover ? await coverForInvite(book.cover) : null,
        },
      })
      await saveClub({
        id, key, bookId: book?.id ?? '', title: title.trim(),
        startsAt: startsAt.toISOString(), link: callLink, guests: club?.guests ?? 0,
      })
      go(`/clubs/${id}`, true)
    } catch (e) {
      setBusy(false)
      setError(e instanceof ApiError && e.status === 403 ? 'This club can only be edited on the phone that created it.' : errorText(e))
    }
  }

  return (
    <main className="page padded">
      <Top fallback="/clubs" />
      <div className="page-head"><h1>{club ? 'Edit book club' : 'Plan a book club'}</h1></div>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        {options.length > 0 && (
          <fieldset className="book-choice">
            <legend>Book</legend>
            <ul className="shelf small">
              {options.map((b) => (
                <li key={b.id}>
                  <button type="button" aria-pressed={book?.id === b.id} aria-label={b.title} onClick={() => {
                    if (title === suggest(book)) setTitle(suggest(b))
                    setBook(b)
                  }}><Cover book={b} /><span>{b.title}</span></button>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        <label className="field">Name<input required maxLength={140} placeholder="Discussing The Idiot" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="pair">
          <label className="field">Date<input type="date" required min={club ? undefined : localDay(new Date())} value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="field">Time<input type="time" required value={time} onChange={(e) => setTime(e.target.value)} /></label>
        </div>
        <label className="field">Google Meet or Zoom link
          <input required inputMode="url" autoCapitalize="none" autoCorrect="off" placeholder="meet.google.com/…" value={link} onChange={(e) => setLink(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>{busy ? 'Saving…' : club ? 'Save changes' : 'Create invite'}</button>
      </form>
    </main>
  )
}
