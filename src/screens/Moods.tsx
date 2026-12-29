import { useMemo, useState } from 'react'
import { css, emotion, layoutMoods, MAP, type EmotionId } from '../moods'
import { go } from '../router'
import { useStore, type Book } from '../store'
import { Link, MoodCanvas, MoodThumb, Sheet, Top } from '../ui'

export function Moods() {
  const { books, marks } = useStore()
  const felt = books
    .map((book) => ({ book, marks: marks.filter((m) => m.bookId === book.id) }))
    .filter((x) => x.marks.length)
    .sort((a, b) => b.book.openedAt - a.book.openedAt)
  return (
    <main className="page padded">
      <div className="page-head"><h1>Moods</h1></div>
      {felt.length ? (
        <ul className="mood-list">
          {felt.map(({ book, marks }) => {
            const top = layoutMoods(marks)[0]
            return (
              <li key={book.id}>
                <Link to={`/moods/${book.id}`}>
                  <MoodThumb marks={marks} />
                  <div><h3>{book.title}</h3><p className="quiet">Mostly {top.emotion.name.toLowerCase()}</p></div>
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="empty"><p>Select any passage while you read and mark how it feels. Your mood maps will appear here.</p></div>
      )}
    </main>
  )
}

export function MoodMap({ book }: { book: Book }) {
  const store = useStore()
  const marks = useMemo(() => store.marks.filter((m) => m.bookId === book.id), [store.marks, book.id])
  const blobs = useMemo(() => layoutMoods(marks), [marks])
  const [open, setOpen] = useState<EmotionId | null>(null)
  const listed = marks.filter((m) => m.emotion === open).sort((a, b) => a.chapter - b.chapter || a.start - b.start)

  return (
    <main className="page padded mood-page">
      <Top title="Mood map" fallback={`/book/${book.id}`} />
      <h1>{book.title}</h1>
      {blobs.length ? (
        <>
          <p className="quiet">You felt {blobs[0].emotion.name.toLowerCase()} the most. Tap a colour to see the passages.</p>
          <div className="mood-map">
            <MoodCanvas blobs={blobs} animated />
            {blobs.map((b) => (
              <button key={b.emotion.id} onClick={() => setOpen(b.emotion.id)}
                aria-label={`${b.emotion.name}: ${b.count} ${b.count === 1 ? 'passage' : 'passages'}`}
                style={{
                  left: `${((b.x - b.r) / MAP.w) * 100}%`, top: `${((b.y - b.r) / MAP.h) * 100}%`,
                  width: `${((b.r * 2) / MAP.w) * 100}%`, height: `${((b.r * 2) / MAP.h) * 100}%`,
                  fontSize: `clamp(17px, ${b.r * 0.22}cqw, 40px)`,
                }}>
                {b.emotion.name}<small>{Math.round(b.share * 100)}%</small>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="empty">
          <p>Nothing marked yet. Select any passage while you read and choose how it feels.</p>
          {book.hasFile && <button className="button" onClick={() => go(`/read/${book.id}`)}>Open the book</button>}
        </div>
      )}
      {open && listed.length > 0 && (
        <Sheet title={emotion(open).name} onClose={() => setOpen(null)}>
          <ul className="passages" style={{ '--mood': css(emotion(open).color) } as React.CSSProperties}>
            {listed.map((m) => (
              <li key={m.id}><button onClick={() => go(`/read/${book.id}?mark=${m.id}`)}>{m.text}</button></li>
            ))}
          </ul>
        </Sheet>
      )}
    </main>
  )
}
