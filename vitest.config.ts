import { defineConfig } from 'vitest/config'

// Some tests play whole scenes through, which takes the machines of CI several times as long as a desk computer.
export default defineConfig({ test: { include: ['src/**/__tests__/**/*.test.{ts,tsx}'], testTimeout: 30_000 } })
