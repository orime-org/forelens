// Every reason a project could not be opened or created; each has a sentence `project.problem.<code>` in every locale.
export const PROJECT_PROBLEM_CODES = ['moved', 'notEmpty', 'alreadyProject', 'notProject', 'newerVersion', 'notCreated', 'unreadable'] as const

// Why a project could not be opened or created. The window turns the code into a sentence in the user's language.
export interface ProjectProblem {
  code: (typeof PROJECT_PROBLEM_CODES)[number]
  path: string
  // The underlying error, for the problems that have one (unreadable, notCreated); shown below the sentence.
  detail?: string
}

// What opening or creating a project folder came to: the folder now open, or why it is not.
export type ProjectOpenResult = { root: string } | { problem: ProjectProblem }
