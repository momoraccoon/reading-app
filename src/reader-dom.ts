import { blobUrl } from './images'
import { css, emotion } from './moods'
import type { Mark } from './store'

/** Fills the article with a chapter. The HTML was sanitised when the book was imported. */
export function renderChapter(root: HTMLElement, html: string, images: Record<string, Blob>, marks: Mark[]) {
  root.innerHTML = html
  root.querySelectorAll<HTMLImageElement>('img[data-src]').forEach((img) => {
    const blob = images[img.dataset.src!]
    if (blob) img.src = blobUrl(blob)
  })
  root.querySelectorAll('a[href]').forEach((a) => {
    a.setAttribute('target', '_blank')
    a.setAttribute('rel', 'noopener noreferrer')
  })
  marks.forEach((m) => paint(root, m))
}

function paint(root: HTMLElement, mark: Mark) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const pieces: Text[] = []
  let at = 0
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    const from = Math.max(mark.start - at, 0)
    const to = Math.min(mark.end - at, node.length)
    if (from < to && node.data.slice(from, to).trim()) pieces.push(Object.assign(node, { cut: [from, to] }))
    at += node.length
    if (at >= mark.end) break
  }
  for (const piece of pieces) {
    const [from, to] = (piece as Text & { cut: [number, number] }).cut
    const target = from ? piece.splitText(from) : piece
    if (to - from < target.length) target.splitText(to - from)
    const el = document.createElement('mark')
    el.dataset.mark = mark.id
    el.style.setProperty('--mood', css(emotion(mark.emotion).color))
    target.replaceWith(el)
    el.append(target)
  }
}

export type Picked = { text: string; start: number; end: number }

/** The current selection as character offsets, which survive font and layout changes. */
export function readSelection(root: HTMLElement): Picked | null {
  const selection = getSelection()
  if (!selection?.rangeCount || selection.isCollapsed) return null
  const range = selection.getRangeAt(0).cloneRange()
  if (!range.intersectsNode(root)) return null
  if (!root.contains(range.startContainer)) range.setStart(root, 0)
  if (!root.contains(range.endContainer)) range.setEnd(root, root.childNodes.length)
  const raw = range.toString()
  const text = raw.trim()
  if (!text) return null
  const before = document.createRange()
  before.setStart(root, 0)
  before.setEnd(range.startContainer, range.startOffset)
  const start = before.toString().length + raw.indexOf(text)
  // For reading back later, keep a space where one paragraph ends and the next begins.
  const copy = document.createElement('div')
  copy.append(range.cloneContents())
  copy.querySelectorAll('p, div, li, br, h1, h2, h3, h4, blockquote').forEach((el) => el.after(' '))
  return { text: copy.textContent!.replace(/\s+/g, ' ').trim(), start, end: start + text.length }
}
