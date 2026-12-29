export type ClubView = {
  title: string
  bookTitle: string
  bookAuthor: string
  startsAt: string
  hasCover: boolean
  guests: number
  amGoing: boolean
  link: string | null
}
export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function call<T>(path: string, options: { method?: string; body?: unknown; key?: string; guest?: string } = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/clubs${path}`, {
      method: options.method ?? 'GET',
      headers: {
        ...(options.body ? { 'content-type': 'application/json' } : {}),
        ...(options.key ? { 'x-key': options.key } : {}),
        ...(options.guest ? { 'x-guest': options.guest } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'You seem to be offline. Connect and try again.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw new ApiError(response.status, data?.error ?? 'The server did not answer. Try again in a moment.')
  return data as T
}

export const formatDay = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso))
export const formatTime = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso))
