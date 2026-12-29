import { useEffect } from 'react'
import { formatDay, formatTime, readInvite } from '../invite'
import { Horizon } from '../ui'

export function Invite({ code }: { code: string }) {
  const club = readInvite(code)
  const title = club?.title
  useEffect(() => {
    if (title) document.title = title
    return () => { document.title = 'Reading' }
  }, [title])

  if (!club) {
    return <main className="page padded invite"><div className="empty"><p role="alert">This invite link is incomplete. Ask your friend to send it again.</p></div></main>
  }
  return (
    <main className="page padded invite">
      <p className="label">You’re invited</p>
      <div className="cover"><Horizon seed={club.bookTitle || club.title} /></div>
      <h1>{club.title}</h1>
      {club.bookTitle && !club.title.includes(club.bookTitle) && <p className="quiet">{club.bookTitle}</p>}
      {club.bookAuthor && <p className="label">{club.bookAuthor}</p>}
      <p className="when">{formatDay(club.startsAt)}<br />{formatTime(club.startsAt)}</p>
      <a className="button primary" href={club.link} target="_blank" rel="noopener noreferrer">Join the call</a>
      <p className="quiet">The call is on {new URL(club.link).hostname}. Open this page again when it starts.</p>
    </main>
  )
}
