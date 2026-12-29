import { useEffect, useState } from 'react'
import { ApiError, call, formatDay, formatTime, type ClubView } from '../api'
import { errorText, Horizon } from '../ui'

/** Remembers this browser, so one friend counts once and can change their mind. No name, no account. */
function guestToken() {
  let token = localStorage.getItem('guest')
  if (!token) localStorage.setItem('guest', (token = crypto.randomUUID()))
  return token
}

export function Invite({ id }: { id: string }) {
  const [club, setClub] = useState<ClubView | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    call<ClubView>(`/${id}`, { guest: guestToken() }).then(setClub, (e) =>
      setError(e instanceof ApiError && e.status === 404 ? 'This book club was cancelled, or the link is incomplete.' : errorText(e)))
  }, [id])

  async function reply(going: boolean) {
    setBusy(true)
    setError('')
    try {
      setClub(await call<ClubView>(`/${id}/rsvp`, { method: 'PUT', body: { guest: guestToken(), going } }))
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
  }

  if (!club) return <main className="page padded invite">{error ? <div className="empty"><p role="alert">{error}</p></div> : <p className="quiet" role="status">Opening the invite…</p>}</main>

  // The host is coming too.
  const people = club.guests + 1
  return (
    <main className="page padded invite">
      <p className="label">You’re invited</p>
      <div className="cover">
        {club.hasCover ? <img src={`/api/clubs/${id}/cover`} alt={`Cover of ${club.bookTitle}`} /> : <Horizon seed={club.bookTitle || club.title} />}
      </div>
      <h1>{club.title}</h1>
      {club.bookTitle && !club.title.includes(club.bookTitle) && <p className="quiet">{club.bookTitle}</p>}
      {club.bookAuthor && <p className="label">{club.bookAuthor}</p>}
      <p className="when">{formatDay(club.startsAt)}<br />{formatTime(club.startsAt)}</p>
      <p className="accent" role="status">{people} {people === 1 ? 'person' : 'people'} going{club.amGoing ? ', including you' : ''}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {club.amGoing ? (
        <>
          {club.link && <a className="button primary" href={club.link} target="_blank" rel="noopener noreferrer">Join the call</a>}
          <p className="quiet">Come back to this page when it starts.</p>
          <button className="button" disabled={busy} onClick={() => reply(false)}>I can’t make it</button>
        </>
      ) : (
        <button className="button primary" disabled={busy} onClick={() => reply(true)}>I’m going</button>
      )}
    </main>
  )
}
