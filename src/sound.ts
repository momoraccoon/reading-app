import { useSyncExternalStore } from 'react'

export const AMBIENT = [
  { id: 'rain', name: 'Rain' },
  { id: 'wind', name: 'Desert wind' },
  { id: 'fire', name: 'Fireplace' },
  { id: 'hum', name: 'Deep hum' },
] as const
export type AmbientId = (typeof AMBIENT)[number]['id']

let ctx: AudioContext | null = null
let current: { id: AmbientId; out: GainNode; stop: () => void } | null = null
let volume = Number(localStorage.getItem('volume') ?? 0.6)
let snapshot: { playing: AmbientId | null; volume: number } = { playing: null, volume }
const listeners = new Set<() => void>()
const emit = () => {
  snapshot = { playing: current?.id ?? null, volume }
  listeners.forEach((l) => l())
}

export const useAmbient = () =>
  useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => snapshot)

/** Noise generated on the device, so these sounds work offline. */
function noise(ac: AudioContext, brown: boolean) {
  const buffer = ac.createBuffer(2, ac.sampleRate * 6, ac.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    let last = 0
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1
      last = (last + 0.02 * white) / 1.02
      data[i] = brown ? last * 3.5 : white
    }
    // Fade the seam so the loop does not click.
    const seam = 2000
    for (let i = 0; i < seam; i++) {
      const t = i / seam
      data[data.length - seam + i] = data[data.length - seam + i] * (1 - t) + data[i] * t
    }
  }
  const source = ac.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.loopStart = 2000 / ac.sampleRate
  source.loopEnd = buffer.duration
  source.start()
  return source
}

function filter(ac: AudioContext, type: BiquadFilterType, frequency: number, q = 0.7) {
  const f = ac.createBiquadFilter()
  f.type = type
  f.frequency.value = frequency
  f.Q.value = q
  return f
}

function gain(ac: AudioContext, value: number) {
  const g = ac.createGain()
  g.gain.value = value
  return g
}

function lfo(ac: AudioContext, rate: number, depth: number, target: AudioParam) {
  const osc = ac.createOscillator()
  osc.frequency.value = rate
  osc.connect(gain(ac, depth)).connect(target)
  osc.start()
  return osc
}

function build(ac: AudioContext, id: AmbientId, out: AudioNode): () => void {
  const nodes: AudioScheduledSourceNode[] = []
  let timer = 0
  if (id === 'rain') {
    const hiss = noise(ac, false)
    const body = noise(ac, true)
    hiss.connect(filter(ac, 'highpass', 900)).connect(filter(ac, 'lowpass', 7000)).connect(gain(ac, 0.09)).connect(out)
    body.connect(filter(ac, 'lowpass', 500)).connect(gain(ac, 0.35)).connect(out)
    nodes.push(hiss, body)
  } else if (id === 'wind') {
    const air = noise(ac, true)
    const band = filter(ac, 'bandpass', 420, 1.1)
    const level = gain(ac, 1.1)
    air.connect(band).connect(level).connect(out)
    nodes.push(air, lfo(ac, 0.07, 220, band.frequency), lfo(ac, 0.11, 0.55, level.gain), lfo(ac, 0.031, 0.3, level.gain))
  } else if (id === 'fire') {
    const bed = noise(ac, true)
    bed.connect(filter(ac, 'lowpass', 380)).connect(gain(ac, 0.55)).connect(out)
    const snap = noise(ac, false)
    const level = gain(ac, 0)
    snap.connect(filter(ac, 'bandpass', 2400, 0.8)).connect(level).connect(out)
    timer = window.setInterval(() => {
      if (Math.random() > 0.45) return
      const at = ac.currentTime + Math.random() * 0.1
      level.gain.cancelScheduledValues(at)
      level.gain.setValueAtTime(0.1 + Math.random() * 0.35, at)
      level.gain.exponentialRampToValueAtTime(0.0001, at + 0.02 + Math.random() * 0.06)
    }, 130)
    nodes.push(bed, snap)
  } else {
    const low = filter(ac, 'lowpass', 420, 0.5)
    low.connect(out)
    ;[55, 55.4, 82.5, 110.3, 165.2].forEach((hz, i) => {
      const osc = ac.createOscillator()
      osc.type = i < 2 ? 'sawtooth' : 'sine'
      osc.frequency.value = hz
      const level = gain(ac, 0.09 / (1 + i * 0.35))
      osc.connect(level).connect(low)
      osc.start()
      nodes.push(osc, lfo(ac, 0.04 + i * 0.017, 0.035 / (1 + i * 0.3), level.gain))
    })
    nodes.push(lfo(ac, 0.03, 180, low.frequency))
  }
  return () => {
    clearInterval(timer)
    nodes.forEach((n) => n.stop())
  }
}

export function stopAmbient() {
  if (!current || !ctx) return
  const { out, stop } = current
  current = null
  out.gain.cancelScheduledValues(ctx.currentTime)
  out.gain.setTargetAtTime(0, ctx.currentTime, 0.25)
  setTimeout(() => {
    stop()
    out.disconnect()
  }, 1500)
  emit()
}

export function playAmbient(id: AmbientId) {
  if (current?.id === id) return
  stopAmbient()
  // Play even when the iPhone's silent switch is on, like a music app would.
  const session = (navigator as { audioSession?: { type: string } }).audioSession
  if (session) session.type = 'playback'
  ctx ??= new AudioContext()
  void ctx.resume()
  const out = gain(ctx, 0)
  out.gain.setTargetAtTime(volume, ctx.currentTime, 0.6)
  out.connect(ctx.destination)
  current = { id, out, stop: build(ctx, id, out) }
  emit()
}

export function setVolume(value: number) {
  volume = value
  localStorage.setItem('volume', String(value))
  if (current && ctx) current.out.gain.setTargetAtTime(value, ctx.currentTime, 0.05)
  emit()
}

/** Turns a normal YouTube, Spotify or Apple Music link into its embeddable player. */
export function toEmbed(link: string): { src: string; height: number; service: string } | null {
  let url: URL
  try {
    url = new URL(link.trim())
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www|m|music)\.(?=youtube)/, '')
  const parts = url.pathname.split('/').filter(Boolean)
  if (host === 'youtube.com' || host === 'youtu.be') {
    const list = url.searchParams.get('list')
    const video = host === 'youtu.be' ? parts[0] : (url.searchParams.get('v') ?? (['shorts', 'live', 'embed'].includes(parts[0]) ? parts[1] : null))
    const base = 'https://www.youtube.com/embed/'
    if (video && /^[\w-]+$/.test(video)) {
      return { src: `${base}${video}?playsinline=1${list ? `&list=${encodeURIComponent(list)}` : ''}`, height: 200, service: 'YouTube' }
    }
    if (list) return { src: `${base}videoseries?playsinline=1&list=${encodeURIComponent(list)}`, height: 200, service: 'YouTube' }
    return null
  }
  if (host === 'open.spotify.com') {
    const at = parts.findIndex((p) => ['track', 'album', 'playlist', 'artist', 'episode'].includes(p))
    if (at < 0 || !/^\w+$/.test(parts[at + 1] ?? '')) return null
    return { src: `https://open.spotify.com/embed/${parts[at]}/${parts[at + 1]}?theme=0`, height: 80, service: 'Spotify' }
  }
  if (host === 'music.apple.com' && parts.length > 2) {
    return { src: `https://embed.music.apple.com${url.pathname}${url.search}`, height: 175, service: 'Apple Music' }
  }
  return null
}
