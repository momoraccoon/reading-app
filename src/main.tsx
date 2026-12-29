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

// Friends opening an invite need neither the library nor the offline copy of the app.
if (!location.pathname.startsWith('/c/')) {
  load().catch((e) => toast(errorText(e)))
  if (import.meta.env.PROD) void navigator.serviceWorker?.register('/sw.js')
}
