import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'

const container = document.getElementById('root')
const app = (
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
)

// index.html ships the landing page prerendered. Hydrate it only when the app
// will render that same page; a signed-in visitor gets redirected, so start fresh.
if (container.hasChildNodes() && location.pathname === '/' && !localStorage.getItem('vigil_token')) {
  hydrateRoot(container, app)
} else {
  container.replaceChildren()
  createRoot(container).render(app)
}
