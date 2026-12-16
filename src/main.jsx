import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import i18n from './i18n/index.js'
// Rubik is BUNDLED (woff2 files ship in the build, split by unicode-range so a
// Hebrew screen only loads the Hebrew + Latin subsets). No Google Fonts request:
// the font renders offline, e.g. a washer reopening the app underground.
import '@fontsource-variable/rubik'
import './index.css'

document.documentElement.dir = i18n.language === 'he' ? 'rtl' : 'ltr'
document.documentElement.lang = i18n.language
import './lib/capacitorBack.js'

// Eruda in-browser devtools — dev mode only, and only when ?debug=1 is in the URL.
// Loaded from CDN so it never enters the production bundle.
if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('debug') === '1') {
  const s = document.createElement('script')
  s.src = 'https://cdn.jsdelivr.net/npm/eruda'
  s.onload = () => window.eruda.init()
  document.head.appendChild(s)
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />)
