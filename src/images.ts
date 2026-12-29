import type { Cover } from './store'

async function toCanvas(image: Blob, maxWidth: number) {
  const bitmap = await createImageBitmap(image).catch(() => {
    throw new Error('That picture could not be opened. Try a JPG or PNG.')
  })
  const scale = Math.min(1, maxWidth / bitmap.width)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#0b0a08'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return { canvas, ctx }
}

export async function makeCover(image: Blob, showTitle: boolean): Promise<Cover> {
  const { canvas, ctx } = await toCanvas(image, 1200)
  const { data } = ctx.getImageData(0, 0, canvas.width, Math.max(1, Math.floor(canvas.height * 0.32)))
  let sum = 0
  let n = 0
  for (let i = 0; i < data.length; i += 4 * 37) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
    n++
  }
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.88))
  if (!blob) throw new Error('That picture could not be saved.')
  return { image: blob, showTitle, tone: sum / n > 140 ? 'light' : 'dark' }
}

/** A small copy of the cover to send along with a club invite. */
export async function coverForInvite(cover: Cover) {
  const { canvas } = await toCanvas(cover.image, 600)
  return canvas.toDataURL('image/jpeg', 0.8)
}

const urls = new WeakMap<Blob, string>()
export function blobUrl(blob: Blob) {
  let url = urls.get(blob)
  if (!url) urls.set(blob, (url = URL.createObjectURL(blob)))
  return url
}
