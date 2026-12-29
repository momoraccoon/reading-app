import { useState } from 'react'
import { parseEpub } from '../epub'
import { makeCover } from '../images'
import { go } from '../router'
import { addBook, removeBook, updateBook, useStore, type Book } from '../store'
import { Cover, errorText, FilePick, Icon, Progress, Segmented, Sheet, toast, Top } from '../ui'
import { EPUB } from './AddBook'

export function BookPage({ book }: { book: Book }) {
  const { marks } = useStore()
  const count = marks.filter((m) => m.bookId === book.id).length
  const [sheet, setSheet] = useState<'cover' | 'edit' | 'remove' | null>(null)
  const [busy, setBusy] = useState(false)

  async function attach(file: File) {
    setBusy(true)
    try {
      const parsed = await parseEpub(file)
      const cover = book.cover ?? (parsed.cover ? await makeCover(parsed.cover, false).catch(() => undefined) : undefined)
      await addBook({ ...book, cover, author: book.author || parsed.author, hasFile: true }, { id: book.id, ...parsed.content })
      toast('Ready to read')
    } catch (e) {
      toast(errorText(e))
    }
    setBusy(false)
  }

  return (
    <main className="page padded">
      <Top fallback="/library" />
      <div className="book-head">
        <button className="cover-button" onClick={() => setSheet('cover')} aria-label="Change cover"><Cover book={book} /></button>
        <h1>{book.title}</h1>
        <p className="label">{book.author}</p>
      </div>
      {book.hasFile ? (
        <>
          <Progress value={book.progress} title={book.title} />
          <button className="button primary" onClick={() => go(`/read/${book.id}`)}>
            {book.shelf === 'finished' ? 'Read again' : book.progress > 0 ? 'Continue reading' : 'Start reading'}
          </button>
        </>
      ) : (
        <FilePick accept={EPUB} className="button primary" onFile={attach}>{busy ? 'Opening the book…' : 'Add the EPUB to read'}</FilePick>
      )}
      <Segmented label="Shelf" value={book.shelf} onChange={(shelf) => void updateBook(book.id, { shelf })}
        options={[['reading', 'Reading'], ['want', 'Want to read'], ['finished', 'Finished']]} />
      <ul className="actions">
        <li><button onClick={() => setSheet('cover')}>Change cover<Icon name="next" size={18} /></button></li>
        <li><button onClick={() => go(`/moods/${book.id}`)}>Mood map<span className="hint">{count ? `${count} marked` : ''}</span><Icon name="next" size={18} /></button></li>
        <li><button onClick={() => go(`/clubs/new?book=${book.id}`)}>Plan a book club<Icon name="next" size={18} /></button></li>
        <li><button onClick={() => setSheet('edit')}>Edit title and author<Icon name="next" size={18} /></button></li>
        <li><button className="danger" onClick={() => setSheet('remove')}>Remove book</button></li>
      </ul>
      {sheet === 'cover' && <CoverSheet book={book} onClose={() => setSheet(null)} />}
      {sheet === 'edit' && <EditSheet book={book} onClose={() => setSheet(null)} />}
      {sheet === 'remove' && (
        <Sheet title="Remove this book?" onClose={() => setSheet(null)}>
          <div className="stack">
            <p className="quiet">{book.title}, your place in it{count ? ` and ${count} marked ${count === 1 ? 'passage' : 'passages'}` : ''} will be deleted from this device.</p>
            <button className="button danger" onClick={() => { go('/library', true); void removeBook(book.id) }}>Remove book</button>
            <button className="button" onClick={() => setSheet(null)}>Keep it</button>
          </div>
        </Sheet>
      )}
    </main>
  )
}

function CoverSheet({ book, onClose }: { book: Book; onClose: () => void }) {
  const [error, setError] = useState('')
  async function pick(file: File) {
    setError('')
    try {
      await updateBook(book.id, { cover: await makeCover(file, true) })
    } catch (e) {
      setError(errorText(e))
    }
  }
  return (
    <Sheet title="Cover" onClose={onClose}>
      <div className="stack">
        <div className="cover-preview"><Cover book={book} /></div>
        {error && <p className="error" role="alert">{error}</p>}
        <FilePick accept="image/*" className="button primary" onFile={pick}>Choose a picture</FilePick>
        {book.cover && (
          <label className="switch">
            <span>Write the title over the picture<small>Turn off if your cover already has the title on it.</small></span>
            <input type="checkbox" role="switch" checked={book.cover.showTitle}
              onChange={(e) => void updateBook(book.id, { cover: { ...book.cover!, showTitle: e.target.checked } })} />
          </label>
        )}
        <button className="button" onClick={onClose}>Done</button>
      </div>
    </Sheet>
  )
}

function EditSheet({ book, onClose }: { book: Book; onClose: () => void }) {
  const [title, setTitle] = useState(book.title)
  const [author, setAuthor] = useState(book.author)
  return (
    <Sheet title="Title and author" onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault()
        void updateBook(book.id, { title: title.trim(), author: author.trim() })
        onClose()
      }}>
        <label className="field">Title<input required value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field">Author<input value={author} onChange={(e) => setAuthor(e.target.value)} /></label>
        <button className="button primary" disabled={!title.trim()}>Save</button>
      </form>
    </Sheet>
  )
}
