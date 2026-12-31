import './zod-config.js'
import { createRoot } from 'react-dom/client'
import { App } from './App.js'
// The fonts subtitles are drawn in, in the picture and in an export; each file is read only when a character needs it.
import '@fontsource-variable/noto-sans-sc'
import '@fontsource-variable/noto-sans-jp'
import '@fontsource-variable/noto-sans-kr'
import './theme/tokens.css'
import './app.css'
import './workspace.css'
import { keepControls } from '../../shared/player.js'

if (navigator.userAgent.includes('Macintosh')) document.documentElement.classList.add('mac')
keepControls(document)
createRoot(document.getElementById('root')!).render(<App />)
