import './zod-config.js'
import { createRoot } from 'react-dom/client'
import { App } from './App.js'
import './theme/tokens.css'
import './app.css'
import './workspace.css'

if (navigator.userAgent.includes('Macintosh')) document.documentElement.classList.add('mac')
createRoot(document.getElementById('root')!).render(<App />)
