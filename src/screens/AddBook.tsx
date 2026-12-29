import { useState } from 'react'
import { parseEpub, type ParsedBook } from '../epub'
import { makeCover } from '../images'
import { go } from '../router'
import { addBook, newId, type Cover as CoverData, type Shelf } from '../store'
import { Cover, errorText, FilePick, Segmented, Sheet, toast } from '../ui'

export const EPUB = '.epub,application/epub+zip'

export function AddBook({ shelf: initial = 'reading', onClose }: { shelf?: Shelf; onClose: () => void }) {
  const [step, setStep] = useState<'choose' | 'opening' | 'details'>('choose')
  const [parsed, setParsed] = useState<ParsedBook | null>(null)
  const [cover, setCover] = useState<CoverData>()
  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [shelf, setShelf] = useState<Shelf>(initial)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function openFile(file: File) {
    setStep('opening')
    setError('')
    try {
      const book = await parseEpub(file)
      setParsed(book)
      setTitle(book.title)
      setAuthor(book.author)
      // A broken picture inside the file should not stop the book from opening.
      setCover(book.cover ? await makeCover(book.cover, false).catch(() => undefined) : undefined)
      setStep('details')
    } catch (e) {
      setError(errorText(e))
      setStep('choose')
    }
  }

  async function save() {
    setSaving(true)
    const id = newId()
    try {
      await addBook(
        {
          id, title: title.trim(), author: author.trim(), shelf, cover,
          addedAt: Date.now(), openedAt: shelf === 'reading' ? Date.now() : 0,
          progress: 0, position: { chapter: 0, at: 0 }, hasFile: !!parsed,
        },
        parsed ? { id, ...parsed.content } : undefined,
      )
      onClose()
      toast(`${title.trim()} added`, { label: 'Open', run: () => go(`/book/${id}`) })
    } catch (e) {
      setSaving(false)
      setError(errorText(e))
    }
  }

  return (
    <Sheet title={step === 'details' ? (parsed ? 'Check the details' : 'Book details') : 'Add a book'} onClose={onClose}>
      {step === 'opening' && <p className="quiet" role="status">Opening the book…</p>}
      {step === 'choose' && (
        <div className="stack">
          {error && <p className="error" role="alert">{error}</p>}
          <FilePick accept={EPUB} className="button primary" onFile={openFile}>Choose EPUB file</FilePick>
          <button className="button" onClick={() => { setShelf('want'); setStep('details') }}>Add a title without a file</button>
        </div>
      )}
      {step === 'details' && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void save() }}>
          <div className="cover-row">
            <Cover book={{ title, cover }} />
            <FilePick accept="image/*" className="button" onFile={(f) =>
              makeCover(f, true).then(setCover, (e) => setError(errorText(e)))}>
              {cover ? 'Change cover' : 'Add your cover'}
            </FilePick>
          </div>
          <label className="field">Title
            <input required value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="field">Author
            <input value={author} onChange={(e) => setAuthor(e.target.value)} />
          </label>
          <Segmented label="Shelf" value={shelf} onChange={setShelf}
            options={[['reading', 'Reading now'], ['want', 'Want to read']]} />
          {error && <p className="error" role="alert">{error}</p>}
          <button className="button primary" disabled={saving || !title.trim()}>{saving ? 'Adding…' : 'Add book'}</button>
        </form>
      )}
    </Sheet>
  )
}
