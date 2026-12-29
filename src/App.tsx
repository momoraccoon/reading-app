import { useEffect } from 'react'
import { go, usePath } from './router'
import { BookPage } from './screens/BookPage'
import { ClubForm, ClubPage, Clubs } from './screens/Clubs'
import { Home } from './screens/Home'
import { Invite } from './screens/Invite'
import { Library } from './screens/Library'
import { MoodMap, Moods } from './screens/Moods'
import { Reader } from './screens/Reader'
import { useStore } from './store'
import { Tabs, Toast } from './ui'

export function App() {
  const url = new URL(usePath(), location.origin)
  const [area, id, action] = url.pathname.split('/').filter(Boolean)
  const invite = area === 'c' && id
  return (
    <>
      {invite ? <Invite code={id} /> : <Screens area={area} id={id} action={action} query={url.searchParams} />}
      {!id && area !== 'c' && <Tabs path={url.pathname} />}
      <Toast />
    </>
  )
}

function Screens({ area, id, action, query }: { area?: string; id?: string; action?: string; query: URLSearchParams }) {
  const { ready, books, clubs } = useStore()
  if (!ready) return null
  const book = books.find((b) => b.id === id)
  const club = clubs.find((c) => c.id === id)
  if (!area) return <Home />
  if (area === 'library') return <Library key={query.get('shelf')} shelf={query.get('shelf')} />
  if (area === 'book' && book) return <BookPage book={book} />
  if (area === 'read' && book) return <Reader key={book.id} book={book} markId={query.get('mark')} />
  if (area === 'moods') {
    if (!id) return <Moods />
    if (book) return <MoodMap book={book} />
  }
  if (area === 'clubs') {
    if (!id) return <Clubs />
    if (id === 'new') return <ClubForm bookId={query.get('book')} />
    if (club) return action === 'edit' ? <ClubForm club={club} bookId={null} /> : <ClubPage club={club} />
  }
  return <Elsewhere />
}

function Elsewhere() {
  useEffect(() => go('/', true), [])
  return null
}
