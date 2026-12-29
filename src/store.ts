import { openDB, type DBSchema } from 'idb'
import { useSyncExternalStore } from 'react'
import type { EmotionId } from './moods'

export type Shelf = 'reading' | 'want' | 'finished'
export type Cover = {
  image: Blob
  /** Own art gets the title typeset over it; a cover from the file already has one. */
  showTitle: boolean
  /** Whether the top of the picture is light or dark, so the title stays legible. */
  tone: 'light' | 'dark'
}
export type Book = {
  id: string
  title: string
  author: string
  shelf: Shelf
  addedAt: number
  openedAt: number
  progress: number
  /** `at` is how far through the chapter; `char` pins the exact spot when the layout changes. */
  position: { chapter: number; at: number; char?: number }
  hasFile: boolean
  cover?: Cover
  /** Link to a soundtrack on YouTube, Spotify or Apple Music. */
  music?: string
}
export type Chapter = { title: string; html: string; length: number }
export type TocEntry = { label: string; chapter: number; anchor: string }
export type Content = {
  id: string
  chapters: Chapter[]
  toc: TocEntry[]
  images: Record<string, Blob>
}
export type Mark = {
  id: string
  bookId: string
  emotion: EmotionId
  text: string
  chapter: number
  start: number
  end: number
  createdAt: number
}
export type ClubEvent = {
  id: string
  bookId: string
  title: string
  bookTitle: string
  bookAuthor: string
  startsAt: string
  link: string
}

interface Schema extends DBSchema {
  books: { key: string; value: Book }
  content: { key: string; value: Content }
  marks: { key: string; value: Mark }
  clubs: { key: string; value: ClubEvent }
}

const db = openDB<Schema>('reading', 1, {
  upgrade(d) {
    d.createObjectStore('books', { keyPath: 'id' })
    d.createObjectStore('content', { keyPath: 'id' })
    d.createObjectStore('marks', { keyPath: 'id' })
    d.createObjectStore('clubs', { keyPath: 'id' })
  },
})

type State = { ready: boolean; books: Book[]; marks: Mark[]; clubs: ClubEvent[] }
let state: State = { ready: false, books: [], marks: [], clubs: [] }
const listeners = new Set<() => void>()

function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

export function useStore() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

export async function load() {
  const d = await db
  const [books, marks, clubs] = await Promise.all([
    d.getAll('books'),
    d.getAll('marks'),
    d.getAll('clubs'),
  ])
  set({ ready: true, books, marks, clubs })
}

const upsert = <T extends { id: string }>(list: T[], item: T) =>
  list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]

export async function addBook(book: Book, content?: Content) {
  // Ask the browser not to clear books when space runs low.
  void navigator.storage?.persist?.()
  const tx = (await db).transaction(['books', 'content'], 'readwrite')
  if (content) void tx.objectStore('content').put(content)
  void tx.objectStore('books').put(book)
  await tx.done
  set({ books: upsert(state.books, book) })
}

export async function updateBook(id: string, patch: Partial<Book>) {
  const current = state.books.find((b) => b.id === id)
  if (!current) return
  const book = { ...current, ...patch }
  set({ books: upsert(state.books, book) })
  await (await db).put('books', book)
}

export async function removeBook(id: string) {
  const marks = state.marks.filter((m) => m.bookId === id)
  const tx = (await db).transaction(['books', 'content', 'marks'], 'readwrite')
  void tx.objectStore('books').delete(id)
  void tx.objectStore('content').delete(id)
  marks.forEach((m) => void tx.objectStore('marks').delete(m.id))
  await tx.done
  set({
    books: state.books.filter((b) => b.id !== id),
    marks: state.marks.filter((m) => m.bookId !== id),
  })
}

export const getContent = async (id: string) => (await db).get('content', id)

export async function saveMark(mark: Mark) {
  set({ marks: upsert(state.marks, mark) })
  await (await db).put('marks', mark)
}

export async function removeMark(id: string) {
  set({ marks: state.marks.filter((m) => m.id !== id) })
  await (await db).delete('marks', id)
}

export async function saveClub(club: ClubEvent) {
  set({ clubs: upsert(state.clubs, club) })
  await (await db).put('clubs', club)
}

export async function removeClub(id: string) {
  set({ clubs: state.clubs.filter((c) => c.id !== id) })
  await (await db).delete('clubs', id)
}

export const newId = () => crypto.randomUUID().replaceAll('-', '')
