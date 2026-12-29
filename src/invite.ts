/** Everything a friend needs to know. It travels inside the invite link, so no server is involved. */
export type Invitation = {
  title: string
  bookTitle: string
  bookAuthor: string
  startsAt: string
  link: string
}

export function inviteUrl({ title, bookTitle, bookAuthor, startsAt, link }: Invitation) {
  const bytes = new TextEncoder().encode(JSON.stringify([title, bookTitle, bookAuthor, startsAt, link]))
  const code = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  return `${location.origin}${location.pathname}#/c/${code}`
}

/** Reads an invite link. Anyone could write one by hand, so nothing in it is trusted. */
export function readInvite(code: string): Invitation | null {
  try {
    const raw = atob(code.replaceAll('-', '+').replaceAll('_', '/'))
    const data: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))))
    if (!Array.isArray(data) || data.length !== 5 || !data.every((x) => typeof x === 'string')) return null
    const [title, bookTitle, bookAuthor, startsAt, link] = data as string[]
    if (!title || isNaN(+new Date(startsAt)) || !callLink(link)) return null
    return { title, bookTitle, bookAuthor, startsAt, link }
  } catch {
    return null
  }
}

/** Accepts "meet.google.com/abc" as well as a full address; anything but https is refused. */
export function callLink(typed: string) {
  const value = typed.trim()
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`)
    return url.protocol === 'https:' && url.hostname.includes('.') ? url.href : null
  } catch {
    return null
  }
}

export const formatDay = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso))
export const formatTime = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso))
