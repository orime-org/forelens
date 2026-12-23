// A published version of ForeLens, and whether it is newer than the one running. `notes` is Markdown.
export interface Release {
  version: string
  url: string
  notes: string
  at: string
  newer: boolean
}
