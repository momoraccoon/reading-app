import { useState } from 'react'
import { useStore, type Shelf } from '../store'
import { Cover, Icon, Link, Segmented } from '../ui'
import { AddBook } from './AddBook'

const EMPTY: Record<Shelf, string> = {
  reading: 'Nothing in progress yet.',
  want: 'Add the books you want to get to next.',
  finished: 'Books you finish will rest here.',
}

export function Library({ shelf: initial }: { shelf: string | null }) {
  const { books } = useStore()
  const [shelf, setShelf] = useState<Shelf>(initial === 'want' || initial === 'finished' ? initial : 'reading')
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const q = query.trim().toLowerCase()
  const shown = books
    .filter((b) => (q ? `${b.title} ${b.author}`.toLowerCase().includes(q) : b.shelf === shelf))
    .sort((a, b) => b.openedAt - a.openedAt || b.addedAt - a.addedAt)
  return (
    <main className="page padded">
      <div className="page-head">
        <h1>Library</h1>
        <button className="icon" onClick={() => setAdding(true)} aria-label="Add a book"><Icon name="plus" /></button>
      </div>
      {books.length > 6 && (
        <label className="search"><Icon name="search" size={18} />
          <input type="search" placeholder="Search title or author" aria-label="Search title or author" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      )}
      {!q && <Segmented label="Shelf" value={shelf} onChange={setShelf}
        options={[['reading', 'Reading'], ['want', 'Want to read'], ['finished', 'Finished']]} />}
      {shown.length ? (
        <ul className="grid">
          {shown.map((b) => (
            <li key={b.id}><Link to={`/book/${b.id}`}><Cover book={b} /><h3>{b.title}</h3><p className="label">{b.author}</p></Link></li>
          ))}
        </ul>
      ) : (
        <div className="empty">
          <p>{q ? `No books match “${query.trim()}”.` : EMPTY[shelf]}</p>
          {!q && shelf !== 'finished' && <button className="button" onClick={() => setAdding(true)}>Add a book</button>}
        </div>
      )}
      {adding && <AddBook shelf={shelf === 'want' ? 'want' : 'reading'} onClose={() => setAdding(false)} />}
    </main>
  )
}
