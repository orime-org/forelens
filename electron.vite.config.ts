import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {},
  // Sandboxed renderers only run CommonJS preload scripts.
  preload: { build: { rolldownOptions: { output: { format: 'cjs' } } } },
  renderer: {
    plugins: [react()],
    build: {
      rolldownOptions: {
        input: { index: resolve(import.meta.dirname, 'src/renderer/index.html'), measure: resolve(import.meta.dirname, 'src/renderer/measure.html') },
      },
    },
  },
})
