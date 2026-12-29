import { DurableObject } from 'cloudflare:workers'

interface Env {
  ASSETS: Fetcher
  CLUBS: DurableObjectNamespace<Club>
}

type Details = {
  title: string
  bookTitle: string
  bookAuthor: string
  startsAt: string
  timeZone: string
  link: string
}
type Stored = Details & { key: string }

const TOKEN = /^[\w-]{16,64}$/
const MAX_GUESTS = 500
const MAX_BODY = 900_000

/** One object per book club: its details, its cover and the anonymous guest list. */
export class Club extends DurableObject<Env> {
  async save(key: string, details: Details, cover: string | null, isNew: boolean) {
    const existing = await this.ctx.storage.get<Stored>('club')
    if (isNew ? existing : existing?.key !== key) return false
    await this.ctx.storage.put('club', { ...details, key })
    if (cover) await this.ctx.storage.put('cover', cover)
    else await this.ctx.storage.delete('cover')
    return true
  }

  async view(guest: string | null) {
    const club = await this.ctx.storage.get<Stored>('club')
    if (!club) return null
    const { key: _key, link, ...details } = club
    const guests = await this.ctx.storage.list({ prefix: 'g:' })
    const amGoing = !!guest && guests.has('g:' + guest)
    return {
      ...details,
      hasCover: (await this.ctx.storage.get('cover')) !== undefined,
      guests: guests.size,
      amGoing,
      // The call link is only handed to people who said they are coming.
      link: amGoing ? link : null,
    }
  }

  async rsvp(guest: string, going: boolean) {
    if (!(await this.ctx.storage.get('club'))) return 'missing'
    if (!going) await this.ctx.storage.delete('g:' + guest)
    else {
      const guests = await this.ctx.storage.list({ prefix: 'g:' })
      if (!guests.has('g:' + guest) && guests.size >= MAX_GUESTS) return 'full'
      await this.ctx.storage.put('g:' + guest, 1)
    }
    return 'ok'
  }

  async cover() {
    return (await this.ctx.storage.get<string>('cover')) ?? null
  }

  async remove(key: string) {
    const club = await this.ctx.storage.get<Stored>('club')
    if (club && club.key !== key) return false
    await this.ctx.storage.deleteAll()
    return true
  }
}

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'cache-control': 'no-store' } })
const fail = (status: number, error: string) => json({ error }, status)

function text(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function parseDetails(body: Record<string, unknown>): Details | string {
  const title = text(body.title, 140)
  if (!title) return 'Give the club a name.'
  const startsAt = new Date(text(body.startsAt, 40))
  if (isNaN(+startsAt)) return 'Choose a date and time.'
  let link: URL
  try {
    link = new URL(text(body.link, 600))
  } catch {
    return 'That meeting link does not look right.'
  }
  if (link.protocol !== 'https:') return 'The meeting link should start with https://'
  let timeZone = text(body.timeZone, 60)
  try {
    new Intl.DateTimeFormat('en', { timeZone })
  } catch {
    timeZone = 'UTC'
  }
  return {
    title,
    bookTitle: text(body.bookTitle, 200),
    bookAuthor: text(body.bookAuthor, 200),
    startsAt: startsAt.toISOString(),
    timeZone: timeZone || 'UTC',
    link: link.href,
  }
}

async function api(request: Request, env: Env, path: string[]) {
  const { method } = request
  const [id, action] = path
  const key = request.headers.get('x-key') ?? ''

  let body: Record<string, unknown> = {}
  if (method === 'POST' || method === 'PUT') {
    const raw = await request.text()
    if (raw.length > MAX_BODY) return fail(413, 'That cover is too large.')
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object') throw 0
      body = parsed as Record<string, unknown>
    } catch {
      return fail(400, 'Bad request.')
    }
  }

  if ((method === 'POST' && !id) || (method === 'PUT' && id && !action)) {
    if (!TOKEN.test(key)) return fail(403, 'Not allowed.')
    if (id && !TOKEN.test(id)) return fail(404, 'Not found.')
    const details = parseDetails(body)
    if (typeof details === 'string') return fail(400, details)
    const cover =
      typeof body.cover === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(body.cover)
        ? body.cover
        : null
    const clubId = id ?? crypto.randomUUID().replaceAll('-', '')
    const saved = await env.CLUBS.getByName(clubId).save(key, details, cover, !id)
    return saved ? json({ id: clubId }) : fail(403, 'Not allowed.')
  }

  if (!id || !TOKEN.test(id)) return fail(404, 'Not found.')
  const club = env.CLUBS.getByName(id)

  if (method === 'GET' && !action) {
    const guest = request.headers.get('x-guest')
    const view = await club.view(guest)
    return view ? json(view) : fail(404, 'Not found.')
  }
  if (method === 'GET' && action === 'cover') {
    const cover = await club.cover()
    if (!cover) return fail(404, 'Not found.')
    const bytes = Uint8Array.from(atob(cover.split(',')[1]), (c) => c.charCodeAt(0))
    return new Response(bytes, {
      headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=300' },
    })
  }
  if (method === 'PUT' && action === 'rsvp') {
    const guest = text(body.guest, 64)
    if (!TOKEN.test(guest)) return fail(400, 'Bad request.')
    const result = await club.rsvp(guest, body.going === true)
    if (result === 'missing') return fail(404, 'Not found.')
    if (result === 'full') return fail(409, 'This club is full.')
    return json(await club.view(guest))
  }
  if (method === 'DELETE' && !action) {
    return (await club.remove(key)) ? json({ ok: true }) : fail(403, 'Not allowed.')
  }
  return fail(405, 'Not allowed.')
}

/** Serves the app for an invite link, with a title and picture for the messenger preview. */
async function invitePage(request: Request, env: Env, id: string) {
  const { origin } = new URL(request.url)
  const page = await env.ASSETS.fetch(new Request(origin + '/'))
  const club = TOKEN.test(id) ? await env.CLUBS.getByName(id).view(null) : null
  if (!club) return page
  const when = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
    timeZone: club.timeZone, timeZoneName: 'short',
  }).format(new Date(club.startsAt))
  const meta: [string, string][] = [
    ['og:title', club.title],
    ['og:description', `${when}. Tap to say you're going.`],
    ['og:type', 'website'],
  ]
  if (club.hasCover) meta.push(['og:image', `${origin}/api/clubs/${id}/cover`])
  const escape = (s: string) =>
    s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
  return new HTMLRewriter()
    .on('title', { element: (el) => void el.setInnerContent(club.title) })
    .on('head', {
      element: (el) =>
        void el.append(
          meta.map(([p, c]) => `<meta property="${p}" content="${escape(c)}">`).join(''),
          { html: true },
        ),
    })
    .transform(page)
}

export default {
  async fetch(request, env) {
    const parts = new URL(request.url).pathname.split('/').filter(Boolean)
    if (parts[0] === 'api') {
      return parts[1] === 'clubs' ? api(request, env, parts.slice(2)) : fail(404, 'Not found.')
    }
    if (parts[0] === 'c' && parts[1]) return invitePage(request, env, parts[1])
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>
