import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { UI_SCALE } from './uiConfig'

document.documentElement.style.setProperty('--ui-scale', String(UI_SCALE))

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
