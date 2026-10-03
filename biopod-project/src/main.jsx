import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Root from './Root.jsx'
import GalleryPage from './gallery/GalleryPage.jsx'

// Two pages: the configurator (/) and the gallery (/gallery, ?kiosk=1, ?admin=1).
// Vercel rewrites every path to index.html, so refreshing /gallery works.
const isGallery = location.pathname.replace(/\/+$/, '') === '/gallery'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {isGallery ? <GalleryPage /> : <Root />}
  </StrictMode>,
)
