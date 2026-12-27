import { cpSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

// The pages agents write to draw a shot import Three.js as it is published (src/main/shot-pages.ts).
const threeForShots = {
  name: 'three-for-shots',
  closeBundle: (): void => {
    for (const part of ['build/three.module.js', 'build/three.core.js', 'examples/jsm'])
      cpSync(resolve(import.meta.dirname, 'node_modules/three', part), resolve(import.meta.dirname, 'out/three', part), { recursive: true })
  },
}

// `electron-vite build --mode test` adds the measurement page and the S3 audio tap for the end-to-end tests; the build
// that is packaged for users carries the app alone.
export default defineConfig(({ mode }) => {
  const forTests = mode === 'test'
  return {
    // The packaged app carries no node_modules, so the main process bundles the packages it imports.
    main: { build: { externalizeDeps: false }, plugins: [threeForShots] },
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
