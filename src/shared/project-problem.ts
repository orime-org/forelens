// Why a project could not be opened or created. The window turns the code into a sentence in the user's language.
export interface ProjectProblem {
  code: 'moved' | 'notEmpty' | 'alreadyProject' | 'notProject' | 'newerVersion' | 'notCreated' | 'unreadable'
  path: string
  // The reader's own message for an unreadable project, shown below the sentence.
  detail?: string
}
