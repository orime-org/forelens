import './zod-config.js'
import { createRoot } from 'react-dom/client'
import { App } from './App.js'
import './theme/tokens.css'
import './app.css'

createRoot(document.getElementById('root')!).render(<App />)
