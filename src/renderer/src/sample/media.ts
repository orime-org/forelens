// The sample film's pictures and finished videos, made from the sample scenes by scripts/build-sample-media.ts with our
// own renderer and exporter, and bundled with the app.
const files = import.meta.glob<string>('./media/*', { eager: true, query: '?url', import: 'default' })

export function sampleMediaUrl(name: string): string | null {
  return files[`./media/${name}`] ?? null
}
