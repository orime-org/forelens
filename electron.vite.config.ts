import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

// `electron-vite build --mode test` adds the measurement page and the S3 audio tap for the end-to-end tests; the build
// that is packaged for users carries the app alone.
export default defineConfig(({ mode }) => {
  const forTests = mode === 'test'
  return {
    // The packaged app carries no node_modules, so the main process bundles the packages it imports.
    main: { build: { externalizeDeps: false } },
    // Sandboxed renderers only run CommonJS preload scripts.
    preload: { build: { rolldownOptions: { output: { format: 'cjs' } } } },
    renderer: {
      plugins: [react()],
      publicDir: forTests ? resolve(import.meta.dirname, 'src/renderer/test-public') : false,
      build: {
        rolldownOptions: {
          input: {
            index: resolve(import.meta.dirname, 'src/renderer/index.html'),
            ...(forTests ? { measure: resolve(import.meta.dirname, 'src/renderer/measure.html') } : {}),
          },
        },
      },
    },
  }
})
