import { z } from 'zod'

// The renderer's Content-Security-Policy forbids eval; jitless keeps zod from probing it with new Function.
// Must be imported before any module that builds a schema.
z.config({ jitless: true })
