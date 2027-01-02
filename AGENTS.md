# ForeLens agent rules

ForeLens is an open-source (Apache-2.0), local-first desktop app for film previsualization: a crew of coding agents builds a grey-box ("white model") 3D scene, the user explores cameras, blocking and timing, and the approved previs is compiled into inputs for the video model the AIGC agent picks for each generation (Seedance 2.5 by default). Product and architecture live in [docs/](docs/README.md); read [docs/engineering/architecture-research.md](docs/engineering/architecture-research.md) before changing a module, a data format or a dependency.

## Stack

**Electron (main process in Node) + React renderer + Three.js, all TypeScript.** Three.js is the only renderer: live preview and export share one scene-evaluation path, so what the user sees is what gets exported.

## Process

- **New or changed behaviour starts with a failing test.** Write the test, run it, confirm it fails because the behaviour is missing, then write the smallest code that passes, then refactor. A test that passes before the code exists is investigated before going on.
- **Never change an assertion, an expected value or skip a test to make code pass,** unless the contract changed, the feature was removed or the test itself is wrong.
- **A design that touches a data format, a module boundary, the agent protocol or a dependency is written down before code.** Maintainers keep design documents privately; the public result lands in `docs/`.
- **Commits and pull requests follow Conventional Commits (`feat|fix|refactor|docs|test|chore|perf|ci: summary`), imperative, at most 72 characters, no trailing full stop.**
- **The version is the release tag's; `package.json` stays at `0.0.0-dev`, and no other file names a version.** Pushing a tag `v1.2.3` on `main` has `installers.yml` build, install and open that version on each system and put the installers on a draft release, which whoever releases completes and publishes.

## Tests

| Tier | Tool | Where | Covers |
|---|---|---|---|
| Unit | Vitest | `__tests__/` beside the code | pure logic: schemas, time maths, scene evaluation, storage |
| Render | Playwright on the measurement page of the test build | `e2e/` | frame output, ID buffer reads |
| End to end | Playwright `_electron` | `e2e/` | the real app started as a user starts it |

- **A claim about what the user sees is settled by the end-to-end tier in the real app;** unit tests only settle what the code computes.
- **End-to-end cases share one app window for the whole run, so the screen does not flash a window for every case.** `launch()` in `e2e/launch.ts` starts each case from a restart of that app (settings, remembered project, system dialogs, window size, the app's page); a case that needs its own user data folder or language, or changes the main process or the page's clock in ways a restart does not undo, passes `fresh: true`. Hand checks keep one window open too.
- **End-to-end cases run in Simplified Chinese (`LANG` in `e2e/text.ts`), and no case writes interface text literally in any language.** Text a case checks comes from the catalogs through `t()` in `e2e/text.ts`, the same catalogs the app renders; a case finds buttons and fields by `data-testid`. Names stored in a project's files (people, props) are data and stay as written.
- **End-to-end tests run muted, so a run never plays through the real output.** Specs that need the measurement page or the audio tap run on the test build (`pnpm build:test`, which `pnpm e2e` runs first); CI's export-speed job runs S4 on the user build (`pnpm build`). The one run that plays through the real output, to record the latency the system reports, is `FORELENS_AUDIBLE=1`, started by hand and never from a script or CI.
- **Performance and timing claims (frame rate, export speed, audio drift) are measured and the numbers recorded with the machine they ran on.**

## Code

- **`pnpm lint` (oxlint, `.oxlintrc.json`) and `pnpm format:check` (oxfmt) pass before a commit, and CI fails without them; `pnpm format` lays the files out.** A rule is switched off in that file with its reason, never worked round in the code.
- **TypeScript is strict: no `any` (use `unknown`), no `var`, no `require()`.**
- **Each part of `src/` imports only what it may, and lint enforces it.** `shared` runs in every process and knows no Node, no React and none of the others; `renderer` reaches Node only through the preload API; `main` takes nothing of the window's code; `preload` passes messages and holds types from `shared` only. Code two parts need goes into `shared`. No import goes round in a circle.
- **A file does one job and stays under 800 lines without blanks and comments; lint enforces the length.** Past it, what can change by itself moves into a module of its own; tests are exempt.
- **Identifiers, comments, log lines, test names and assertion messages are English.** Tests of multilingual behaviour may contain other scripts.
- **Time is an integer frame plus the project frame rate, never floating seconds.**
- **A comment says only why the code is the way it is, when the code cannot say it.**

## Data

- **Creative content (world, characters, props, locations, scenes, shots, actions, cameras, lights, script, agent notes) is JSON or Markdown in the project folder, validated by zod on every read and write.**
- **Records (tasks and their change log, chat, annotations, asset index, generation records and cost) live in one SQLite file in the project folder, opened with Node's built-in `node:sqlite`.**
- **Only the main process writes project data.** Agents change it through MCP tools, which check the agent's identity and locks.
- **Every schema change ships with a migration that upgrades existing projects when they are opened.**

## Interface

- **No interface text is written in code: every string comes from `locales/<code>.json` (en, zh-CN, zh-TW, ja, ko) in ICU message format.** Language names are shown in their own script.
- **Interface colours come from CSS variables with a light and a dark set; the theme follows the system unless the user picks one.** The 3D preview and exported white-model video never change with the theme.
- **The renderer reaches Node only through a whitelisted preload API.** `contextIsolation` stays on and `nodeIntegration` off.

## Dependencies and licences

- **MIT, Apache-2.0, BSD and ISC dependencies may be added; anything else is checked before adding.** MPL-2.0 is allowed unmodified (file-level copyleft). No GPL or AGPL code in the app bundle; scripts that call Blender's Python API are GPL and live in their own separately shipped component.
- **Bundled assets (models, animations, textures) are CC0 or Apache-2.0-compatible and may be redistributed in this repository.** Fonts may also be under OFL-1.1, unmodified.
- **Secrets never enter the repository.** `.env` is ignored; `.env.example` lists names only.
