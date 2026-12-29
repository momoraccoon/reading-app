import '@fontsource/cormorant-garamond/300.css'
import '@fontsource/cormorant-garamond/400.css'
import '@fontsource/cormorant-garamond/500.css'
import '@fontsource-variable/jost'
import '@fontsource-variable/literata'
import '@fontsource-variable/literata/wght-italic.css'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { load } from './store'
import { errorText, toast } from './ui'

createRoot(document.getElementById('root')!).render(<App />)

load().catch((e) => toast(errorText(e)))

// Friends opening an invite don't need an offline copy of the whole app.
if (import.meta.env.PROD && !location.hash.startsWith('#/c/')) void navigator.serviceWorker?.register('sw.js')
