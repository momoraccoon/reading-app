import DOMPurify from 'dompurify'
import { strFromU8, unzip, type Unzipped } from 'fflate'
import type { Chapter, Content, TocEntry } from './store'

export type ParsedBook = {
  title: string
  author: string
  cover?: Blob
  content: Omit<Content, 'id'>
}

const all = (root: Document | Element, name: string) =>
  Array.from(root.getElementsByTagNameNS('*', name))
const parseXml = (source: string) => new DOMParser().parseFromString(source, 'application/xml')

/** Resolves "../img/a.png" against the folder of the file that mentions it. */
function resolve(from: string, href: string) {
  let path = href.split('#')[0]
  try {
    path = decodeURIComponent(path)
  } catch {
    /* keep the raw path */
  }
  if (!path) return from
  const parts = path.startsWith('/') ? [] : from.split('/').slice(0, -1)
  for (const p of path.split('/')) {
    if (p === '..') parts.pop()
    else if (p && p !== '.') parts.push(p)
  }
  return parts.join('/')
}

const IMAGE_TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', svg: 'image/svg+xml',
}

/**
 * Books often carry italics and centring in their own stylesheet. We keep only that
 * meaning and drop everything else, so every book reads in the same clean typography.
 */
function readStyles(css: string) {
  const map = new Map<string, Set<string>>()
  for (const [, selectors, rules] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const keep: string[] = []
    if (/font-style\s*:\s*(italic|oblique)/i.test(rules)) keep.push('e-italic')
    if (/font-weight\s*:\s*(bold|[6-9]00)/i.test(rules)) keep.push('e-bold')
    if (/text-align\s*:\s*center/i.test(rules)) keep.push('e-center')
    if (/font-variant[\w-]*\s*:\s*small-caps/i.test(rules)) keep.push('e-caps')
    if (!keep.length) continue
    for (const selector of selectors.split(',')) {
      const name = selector.trim().match(/^[a-z0-9]*\.([\w-]+)$/i)?.[1]
      if (!name) continue
      const styles = map.get(name) ?? new Set<string>()
      keep.forEach((k) => styles.add(k))
      map.set(name, styles)
    }
  }
  return map
}

export async function parseEpub(file: File): Promise<ParsedBook> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const zip = await new Promise<Unzipped>((done, reject) =>
    unzip(bytes, (error, data) => (error ? reject(error) : done(data))),
  ).catch(() => {
    throw new Error("This file isn't an EPUB, or it is damaged.")
  })
  const read = (path: string) => (zip[path] ? strFromU8(zip[path]) : undefined)

  const encryption = read('META-INF/encryption.xml')
  if (encryption) {
    // Obfuscated fonts are harmless. Anything else means the text itself is locked.
    const locked = all(parseXml(encryption), 'EncryptionMethod').some(
      (m) => !/obfuscation|font/i.test(m.getAttribute('Algorithm') ?? ''),
    )
    if (locked) throw new Error('This book is copy-protected (DRM), so it can only open in the store app it came from.')
  }

  const container = read('META-INF/container.xml')
  const opfPath = container && all(parseXml(container), 'rootfile')[0]?.getAttribute('full-path')
  const opfSource = opfPath && read(opfPath)
  if (!opfPath || !opfSource) throw new Error("This file isn't an EPUB, or it is damaged.")
  const opf = parseXml(opfSource)

  const manifest = new Map(
    all(opf, 'item').map((item) => [
      item.getAttribute('id') ?? '',
      {
        path: resolve(opfPath, item.getAttribute('href') ?? ''),
        type: item.getAttribute('media-type') ?? '',
        properties: item.getAttribute('properties') ?? '',
      },
    ]),
  )
  const items = [...manifest.values()]
  const imageBlob = (path: string) => {
    const type = IMAGE_TYPES[path.split('.').pop()?.toLowerCase() ?? ''] ??
      items.find((i) => i.path === path)?.type
    return zip[path] && type?.startsWith('image/')
      ? new Blob([zip[path] as Uint8Array<ArrayBuffer>], { type })
      : undefined
  }

  const coverId = all(opf, 'meta').find((m) => m.getAttribute('name') === 'cover')?.getAttribute('content')
  const coverPath =
    items.find((i) => i.properties.split(/\s+/).includes('cover-image'))?.path ??
    (coverId ? manifest.get(coverId)?.path : undefined) ??
    items.find((i) => i.type.startsWith('image/') && /cover/i.test(i.path))?.path

  const styles = readStyles(
    items.filter((i) => i.type === 'text/css').map((i) => read(i.path) ?? '').join('\n'),
  )

  const images: Record<string, Blob> = {}
  const docs: { path: string; body: HTMLElement; length: number }[] = []
  for (const ref of all(opf, 'itemref')) {
    const path = manifest.get(ref.getAttribute('idref') ?? '')?.path
    const source = path && read(path)
    if (!path || !source) continue
    const body = cleanChapter(source, path, styles, (src) => {
      if (images[src]) return true
      const blob = imageBlob(src)
      if (blob) images[src] = blob
      return !!blob
    })
    const length = body.textContent!.trim().length
    // Skip blank pages, and the page that only shows the cover.
    if (!length && (!body.querySelector('img') || docs.length === 0)) continue
    docs.push({ path, body, length: Math.max(length, 1) })
  }
  if (!docs.length) throw new Error('There is no readable text in this book.')

  const index = new Map(docs.map((d, i) => [d.path, i]))
  for (const { body, path } of docs) {
    body.querySelectorAll('a[data-href]').forEach((a) => {
      const href = a.getAttribute('data-href')!
      a.removeAttribute('data-href')
      const chapter = index.get(resolve(path, href))
      if (chapter !== undefined) a.setAttribute('data-goto', `${chapter}#${href.split('#')[1] ?? ''}`)
    })
  }

  let toc = readToc(items, opf, manifest, read, index)
  const heading = (body: HTMLElement) =>
    body.querySelector('h1,h2,h3')?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 90)
  const chapters: Chapter[] = docs.map(({ body, length }, i) => ({
    title: toc.find((t) => t.chapter === i)?.label || heading(body) || `Part ${i + 1}`,
    html: body.innerHTML,
    length,
  }))
  if (!toc.length) toc = chapters.map((c, i) => ({ label: c.title, chapter: i, anchor: '' }))

  const meta = (name: string) =>
    all(opf, name).find((e) => e.namespaceURI?.includes('purl.org/dc'))?.textContent?.trim()
  return {
    title: meta('title') || file.name.replace(/\.epub$/i, ''),
    author: meta('creator') || '',
    cover: coverPath ? imageBlob(coverPath) : undefined,
    content: { chapters, toc, images },
  }
}

function cleanChapter(
  source: string,
  path: string,
  styles: Map<string, Set<string>>,
  useImage: (path: string) => boolean,
) {
  let parsed: Document = new DOMParser().parseFromString(source, 'application/xhtml+xml')
  if (all(parsed, 'parsererror').length || !all(parsed, 'body')[0]) {
    parsed = new DOMParser().parseFromString(source, 'text/html')
  }
  // An inert document: nothing in it loads or runs while we clean it.
  const inert = document.implementation.createHTMLDocument('')
  const raw = inert.createElement('div')
  for (const node of Array.from(all(parsed, 'body')[0]?.childNodes ?? [])) {
    raw.append(inert.importNode(node, true))
  }

  all(raw, 'svg').forEach((svg) => {
    const image = all(svg, 'image')[0]
    const href = image?.getAttribute('href') ?? image?.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
    if (!href) return
    const img = inert.createElement('img')
    img.setAttribute('src', href)
    svg.replaceWith(img)
  })
  raw.querySelectorAll('img').forEach((img) => {
    const src = resolve(path, img.getAttribute('src') ?? '')
    img.removeAttribute('src')
    img.removeAttribute('srcset')
    if (useImage(src)) img.setAttribute('data-src', src)
    else img.remove()
  })
  raw.querySelectorAll('a').forEach((a) => {
    const href = a.getAttribute('href')
    if (!href || /^https?:/i.test(href)) return
    a.removeAttribute('href')
    a.setAttribute('data-href', href)
  })
  raw.querySelectorAll('[class]').forEach((el) => {
    const kept = new Set<string>()
    el.classList.forEach((c) => styles.get(c)?.forEach((s) => kept.add(s)))
    if (kept.size) el.setAttribute('class', [...kept].join(' '))
    else el.removeAttribute('class')
  })

  const body = inert.createElement('div')
  body.innerHTML = DOMPurify.sanitize(raw.innerHTML, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'video', 'audio', 'source', 'picture'],
    FORBID_ATTR: ['style', 'width', 'height', 'align', 'bgcolor', 'color'],
  })
  return body
}

function readToc(
  items: { path: string; type: string; properties: string }[],
  opf: Document,
  manifest: Map<string, { path: string }>,
  read: (path: string) => string | undefined,
  index: Map<string, number>,
): TocEntry[] {
  const entries: TocEntry[] = []
  const add = (from: string, label?: string | null, href?: string | null) => {
    const chapter = href ? index.get(resolve(from, href)) : undefined
    const clean = label?.replace(/\s+/g, ' ').trim()
    if (chapter !== undefined && clean) entries.push({ label: clean, chapter, anchor: href!.split('#')[1] ?? '' })
  }

  const nav = items.find((i) => i.properties.split(/\s+/).includes('nav'))?.path
  if (nav) {
    const doc = new DOMParser().parseFromString(read(nav) ?? '', 'text/html')
    const navs = Array.from(doc.querySelectorAll('nav'))
    const toc = navs.find((n) => n.getAttribute('epub:type') === 'toc') ?? navs[0]
    toc?.querySelectorAll('a').forEach((a) => add(nav, a.textContent, a.getAttribute('href')))
  }
  if (!entries.length) {
    const ncx =
      manifest.get(all(opf, 'spine')[0]?.getAttribute('toc') ?? '')?.path ??
      items.find((i) => i.type.includes('dtbncx'))?.path
    if (ncx) {
      for (const point of all(parseXml(read(ncx) ?? ''), 'navPoint')) {
        add(ncx, all(point, 'text')[0]?.textContent, all(point, 'content')[0]?.getAttribute('src'))
      }
    }
  }
  return entries
}
