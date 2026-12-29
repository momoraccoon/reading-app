import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Emits sw.js with the exact list of built files, so the app opens offline. */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter(
        (f) => /\.(js|css|woff2)$/.test(f) && !/vietnamese|greek/.test(f),
      )
      const version = ['static-2', ...files].join('|').split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const CACHE = 'reading-${version}'
// Files are the same for everyone, whatever the host's Vary header says.
const ANY = { ignoreVary: true }
const FILES = ${JSON.stringify(['./', 'manifest.webmanifest', 'icon-192.png', ...files])}
self.addEventListener('install', (e) => {
  self.skipWaiting()
  // While a new version is going live, a missing file can come back as the HTML page.
  // Refuse to store that: the install fails and the browser retries later.
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(FILES.map(async (f) => {
    const r = await fetch(f, { cache: 'reload' })
    const html = (r.headers.get('content-type') || '').includes('text/html')
    if (!r.ok || html !== (f === './')) throw new Error('Not ready: ' + f)
    await c.put(f, r)
  }))))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('reading-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.match('./', ANY)))
    return
  }
  e.respondWith(caches.match(e.request, ANY).then((hit) => hit || fetch(e.request)))
})
`,
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  // Relative addresses, so the app works at github.io/<any-name>/.
  base: './',
})
