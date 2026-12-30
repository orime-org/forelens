import './zod-config.js'
import { createRoot } from 'react-dom/client'
import { App } from './App.js'
import './theme/tokens.css'
import './app.css'
import './workspace.css'
import { keepControls } from '../../shared/player.js'

if (navigator.userAgent.includes('Macintosh')) document.documentElement.classList.add('mac')
keepControls(document)
createRoot(document.getElementById('root')!).render(<App />)
