import { useState } from 'react'
import { callLink, formatDay, formatTime, inviteUrl } from '../invite'
import { go } from '../router'
import { newId, removeClub, saveClub, useStore, type Book, type ClubEvent } from '../store'
import { Cover, Icon, Link, Sheet, toast, Top } from '../ui'

const HOURS = 3_600_000

export function Clubs() {
  const { clubs, books } = useStore()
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
  const url = inviteUrl(club)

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
      toast('Could not copy. Press and hold the link instead.')
    }
  }

  return (
    <main className="page padded">
      <Top fallback="/clubs" />
      <div className="book-head">
        <Cover book={book ?? { title: club.title }} />
        <h1>{club.title}</h1>
        <p>{formatDay(club.startsAt)}<br />{formatTime(club.startsAt)}</p>
      </div>
      <button className="button primary" onClick={share}>Send the invite</button>
      <p className="invite-url">{url}</p>
      <ul className="actions">
        <li><a href={club.link} target="_blank" rel="noopener noreferrer">Join the call<Icon name="next" size={18} /></a></li>
        <li><button onClick={() => go(`/clubs/${club.id}/edit`)}>Edit details<Icon name="next" size={18} /></button></li>
        <li><button className="danger" onClick={() => setCancelling(true)}>Delete this club</button></li>
      </ul>
      {cancelling && (
        <Sheet title="Delete this club?" onClose={() => setCancelling(false)}>
          <div className="stack">
            <p className="quiet">It will disappear from your list. The invites you already sent will keep opening, so let your friends know.</p>
            <button className="button danger" onClick={() => { go('/clubs', true); void removeClub(club.id) }}>Delete this club</button>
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

  async function submit() {
    const startsAt = new Date(`${date}T${time}`)
    const href = callLink(link)
    if (isNaN(+startsAt)) return setError('Choose a date and time.')
    if (!href) return setError('That meeting link does not look right.')
    const id = club?.id ?? newId()
    await saveClub({
      id, bookId: book?.id ?? '', title: title.trim(),
      // Kept with the club, so the invite still works if the book is removed later.
      bookTitle: book?.title ?? club?.bookTitle ?? '', bookAuthor: book?.author ?? club?.bookAuthor ?? '',
      startsAt: startsAt.toISOString(), link: href,
    })
    go(`/clubs/${id}`, true)
    if (club) toast('Saved. Send the invite again so friends get the changes.')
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
        <button className="button primary" >{club ? 'Save changes' : 'Create invite'}</button>
      </form>
    </main>
  )
}
