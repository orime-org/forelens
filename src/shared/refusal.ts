// A change the scene rules refuse, with what it is about, so the window can say it in the user's language
// (locales: refusal.<code>) and an agent reads the English message.
export type RefusalCode =
  | 'startsOnMissing'
  | 'startLoop'
  | 'followed'
  | 'noUsualLength'
  | 'tooLong'
  | 'pastSceneEnd'
  | 'noPace'
  | 'oneStart'
  | 'shotPastEnd'
  | 'shotsTogether'
  | 'firstShot'
  | 'noAction'

export class Refusal extends Error {
  constructor(
    readonly code: RefusalCode,
    // Ids of actions are under `action` and `actions`, shots under `shot` and `other` with their edit version under
    // `version`, sounds under `sound`, numbers as they are.
    readonly params: Record<string, string | number>,
    message: string,
  ) {
    super(message)
    this.name = 'Refusal'
  }
}
