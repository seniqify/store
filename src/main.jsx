import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './storefront-dark.css'
import App from './App.jsx'
import { startVersionGuard } from './utils/versionGuard'
import { captureInstallPrompt } from './pwa/pwa.js'

// Keep the browser's "Install app" event for our own Install buttons. It can
// fire before any screen is drawn, so it is caught here, first.
captureInstallPrompt()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Reload stale tabs to the latest deployed build (never mid-typing).
startVersionGuard()
