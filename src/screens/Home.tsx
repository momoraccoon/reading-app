import { useState } from 'react'
import { blobUrl } from '../images'
import { go } from '../router'
import { useStore, type Book, type Shelf } from '../store'
import { Cover, Horizon, Icon, Link, Progress } from '../ui'
import { AddBook } from './AddBook'

const isPhone = /iPhone|iPad|Android/i.test(navigator.userAgent)
const isInstalled =
  matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone

export function Home() {
  const { books } = useStore()
  const [adding, setAdding] = useState<Shelf | null>(null)
  const reading = books.filter((b) => b.shelf === 'reading').sort((a, b) => b.openedAt - a.openedAt)
  const want = books.filter((b) => b.shelf === 'want').sort((a, b) => b.addedAt - a.addedAt)
  const [now, ...others] = reading

  return (
    <main className="page home">
      <Hero book={now} onAdd={() => setAdding('reading')} />

      {others.length > 0 && (
        <section>
          <div className="section-head"><h2 className="label">Also in progress</h2><Link to="/library">All</Link></div>
          <ul className="rows">
            {others.map((b) => (
              <li key={b.id}>
                <Link to={`/book/${b.id}`} className="row">
                  <Cover book={b} />
                  <div>
                    <h3>{b.title}</h3>
                    <p className="label">{b.author}</p>
                    <Progress value={b.progress} title={b.title} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {books.length > 0 && (
        <section>
          <div className="section-head">
            <h2 className="label">Want to read</h2>
            {want.length > 0 && <Link to="/library?shelf=want">{want.length} {want.length === 1 ? 'book' : 'books'}</Link>}
          </div>
          <ul className="shelf">
            {want.map((b) => (
              <li key={b.id}>
                <Link to={`/book/${b.id}`}>
                  <Cover book={b} />
                  <h3>{b.title}</h3>
                  <p className="label">{b.author}</p>
                </Link>
              </li>
            ))}
            <li>
              <button className="add-tile" onClick={() => setAdding('want')}><Icon name="plus" /><span>Add a book</span></button>
            </li>
          </ul>
        </section>
      )}

      {adding && <AddBook shelf={adding} onClose={() => setAdding(null)} />}
    </main>
  )
}

function Hero({ book, onAdd }: { book?: Book; onAdd: () => void }) {
  const cover = book?.cover
  // Own art fills the screen with the title typeset over it; a ready-made cover is shown whole.
  const art = !cover || cover.showTitle
  return (
    <section className={`hero ${art ? 'art' : 'whole'} ${art && cover?.tone === 'light' ? 'on-light' : ''}`}>
      <div className="hero-image">
        {cover ? <img src={blobUrl(cover.image)} alt="" /> : <Horizon seed={book?.title ?? 'dune'} />}
      </div>
      <header className="hero-top">
        <span className="label">{book ? 'Now reading' : 'Your reading'}</span>
        <button className="icon" onClick={onAdd} aria-label="Add a book"><Icon name="plus" /></button>
      </header>
      {book ? (
        <>
          <Link to={`/book/${book.id}`} className="hero-book">
            {art ? (
              <><p className="label">{book.author}</p><h1>{book.title}</h1></>
            ) : (
              <><Cover book={book} /><h1>{book.title}</h1><p className="label">{book.author}</p></>
            )}
          </Link>
          <div className="hero-actions">
            <Progress value={book.progress} title={book.title} />
            {book.hasFile
              ? <button className="button primary" onClick={() => go(`/read/${book.id}`)}>{book.progress > 0 ? 'Continue reading' : 'Start reading'}</button>
              : <button className="button primary" onClick={() => go(`/book/${book.id}`)}>Add the EPUB to read</button>}
          </div>
        </>
      ) : (
        <>
          <div className="hero-book"><h1>What are you reading?</h1></div>
          <div className="hero-actions">
            {isPhone && !isInstalled && (
              <p className="note">Install first: open the browser’s Share or menu button and choose Add to Home Screen. Books stay in the place where you add them.</p>
            )}
            <button className="button primary" onClick={onAdd}>Add your first book</button>
          </div>
        </>
      )}
    </section>
  )
}
