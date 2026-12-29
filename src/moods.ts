import type { Mark } from './store'

type RGB = [number, number, number]

/** `color` is the body of the blob, `deep` the second hue that gives it a mesh-gradient drift. */
export const EMOTIONS = [
  { id: 'curiosity', name: 'Curiosity', color: [92, 190, 172], deep: [38, 134, 150] },
  { id: 'empathy', name: 'Empathy', color: [236, 158, 176], deep: [214, 106, 128] },
  { id: 'tension', name: 'Tension', color: [232, 112, 72], deep: [190, 62, 48] },
  { id: 'joy', name: 'Joy', color: [248, 206, 96], deep: [238, 164, 66] },
  { id: 'sadness', name: 'Sadness', color: [112, 160, 226], deep: [66, 104, 190] },
  { id: 'shock', name: 'Shock', color: [186, 146, 240], deep: [134, 92, 208] },
] as const satisfies readonly { id: string; name: string; color: RGB; deep: RGB }[]

export type Emotion = (typeof EMOTIONS)[number]
export type EmotionId = Emotion['id']
export const emotion = (id: EmotionId) => EMOTIONS.find((e) => e.id === id)!
export const css = (c: readonly number[]) => `rgb(${c.join(' ')})`

export type Blob2 = { emotion: Emotion; count: number; share: number; x: number; y: number; r: number }
export const MAP = { w: 100, h: 124 }

/** Sizes each emotion by its share of marks (by area) and settles them next to each other. */
export function layoutMoods(marks: Mark[]): Blob2[] {
  const blobs = EMOTIONS.map((e) => ({ emotion: e as Emotion, count: marks.filter((m) => m.emotion === e.id).length }))
    .filter((b) => b.count)
    .sort((a, b) => b.count - a.count)
    .map((b, i) => {
      const share = b.count / marks.length
      const angle = i * 2.4 + 0.6
      return {
        ...b,
        share,
        r: Math.max(12, Math.sqrt((share * 0.43 * MAP.w * MAP.h) / Math.PI)),
        x: MAP.w / 2 + Math.cos(angle) * i * 9,
        y: MAP.h / 2 + Math.sin(angle) * i * 11,
      }
    })
  for (let step = 0; step < 500; step++) {
    for (const a of blobs) {
      a.x += (MAP.w / 2 - a.x) * 0.012
      a.y += (MAP.h / 2 - a.y) * 0.008
      for (const b of blobs) {
        if (a === b) continue
        const dx = a.x - b.x || 0.01
        const dy = a.y - b.y || 0.01
        const d = Math.hypot(dx, dy)
        const gap = (a.r + b.r) * 0.97 - d
        if (gap > 0) {
          const push = (gap / d) * 0.5 * (b.r / (a.r + b.r))
          a.x += dx * push
          a.y += dy * push
        }
      }
      // Room for the soft edge, so no blob is cut off by the frame.
      const edge = Math.min(a.r * 1.22 + 4.8, MAP.w / 2)
      a.x = Math.min(MAP.w - edge, Math.max(edge, a.x))
      a.y = Math.min(MAP.h - edge, Math.max(edge, a.y))
    }
  }
  return blobs
}

/** Paints the blobs as one soft field, so neighbouring feelings bleed into each other. */
export function paintMoods(ctx: CanvasRenderingContext2D, blobs: Blob2[], time: number) {
  const { width, height } = ctx.canvas
  const image = ctx.createImageData(width, height)
  const out = image.data
  const scale = MAP.w / width
  for (let py = 0, i = 0; py < height; py++) {
    for (let px = 0; px < width; px++, i += 4) {
      const x0 = px * scale
      const y0 = py * scale
      const x = x0 + 3.2 * Math.sin(y0 * 0.075 + time * 0.5) + 1.6 * Math.sin(y0 * 0.17 - time * 0.36)
      const y = y0 + 3.2 * Math.sin(x0 * 0.068 - time * 0.42) + 1.6 * Math.sin(x0 * 0.15 + time * 0.3)
      let r = 0, g = 0, b = 0, sum = 0, empty = 1
      for (let k = 0; k < blobs.length; k++) {
        const blob = blobs[k]
        const d = Math.hypot(x - blob.x, y - blob.y) / blob.r
        if (d > 1.5) continue
        const t = Math.min(1, Math.max(0, (1.22 - d) / 0.62))
        const cover = t * t * (3 - 2 * t)
        const weight = Math.exp(-d * d * 3.2)
        const drift = 0.5 + 0.5 * Math.sin(((x - blob.x) * 1.7 + (y - blob.y) * 2.3) / blob.r + time * 0.35 + k * 2)
        const mix = Math.min(1, drift * 0.55 + d * d * 0.4)
        const { color, deep } = blob.emotion
        r += weight * (color[0] + (deep[0] - color[0]) * mix)
        g += weight * (color[1] + (deep[1] - color[1]) * mix)
        b += weight * (color[2] + (deep[2] - color[2]) * mix)
        sum += weight
        empty *= 1 - cover
      }
      if (!sum) continue
      out[i] = r / sum
      out[i + 1] = g / sum
      out[i + 2] = b / sum
      out[i + 3] = 255 * (1 - empty)
    }
  }
  ctx.putImageData(image, 0, 0)
}
