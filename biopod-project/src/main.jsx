import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/newsreader/300.css'
import '@fontsource/newsreader/300-italic.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import './theme/tokens.css'
import './theme/field.css'
import { applyTheme, getTheme } from './theme/theme'
import Root from './Root.jsx'
import GalleryPage from './gallery/GalleryPage.jsx'

// Two pages: the configurator (/) and the gallery (/gallery, ?kiosk=1, ?admin=1).
// Vercel rewrites every path to index.html, so refreshing /gallery works.
applyTheme(getTheme())   // index.html sets it before paint; this fills in data-family + theme-color

const isGallery = location.pathname.replace(/\/+$/, '') === '/gallery'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {isGallery ? <GalleryPage /> : <Root />}
  </StrictMode>,
)
