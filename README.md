# ForeLens

English · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

**See before you generate.**

ForeLens is an open-source desktop app for making films with AI. You bring an idea or a script. A crew of AI agents breaks it into scenes, builds each scene as a simple 3D "white model" and films it with virtual cameras. You watch, ask for changes, and only when the scene is right is it turned into real video.

A video model charges for every try. In the white model, moving an actor, changing a camera or rewriting a line costs no generation, so you settle the scene there first.

![The ForeLens workspace: the crew on the left, the scene in 3D, and the timeline below](docs/images/workspace-en.png)

> **Early version (0.0.1).** The way from an idea to real video works, and things still change from week to week. [What is not there yet](#not-there-yet) lists the gaps.

## What you can do

| Step | What happens |
|---|---|
| Start from anything | Type an idea, or drop in a script, pictures and other files. Type `@` to name one of them. |
| Work with a crew | The Director writes and breaks down the script and hands out the work. Look & sound builds the sets and props and keeps every one the same from scene to scene, with the light, ambience and music. Filming stages the scenes, places the cameras and makes the videos. Every character gets an Actor. Add agents of your own for anything else. |
| Watch the previz | Each scene plays in 3D with its actors, moving cameras and cuts. Look through any camera, or fly around freely. |
| Read the timeline | Every actor's actions, with their dialogue and narration right below. Lights, sound effects and music have rows of their own. |
| Hear the lines | On macOS, lines are read out by the computer's own voices, a different one for each speaker where it can. It costs nothing. |
| Ask for a change | Click the picture, a line of the script or a block on the timeline, and write what should change. An agent does it. |
| Catch mistakes early | ForeLens checks movement against physical rules, such as walking too fast or standing inside a table, and marks problems on the timeline. |
| Generate the real video | Filming records the white-model video and sends it to a video model with your reference pictures. The results of every scene are listed in one place, where you pin notes on what to change. |
| Render a shot with code | Titles, charts, screens and abstract effects need no video model. Pick *Rendered by code* under a shot on the storyboard and Filming writes a page that draws it, frame by frame, with the scene's own camera. It costs nothing, and the clip joins the others in shot order. |

## Get started

There is no download yet, so ForeLens runs from source.

### What you need

| | |
|---|---|
| Computer | Developed and used on a Mac with Apple silicon. Automated checks also start the app on Windows and Linux. |
| Node.js | 24 or later |
| An AI agent | The crew works through one of yours: [Claude Code](https://code.claude.com/docs), [Codex](https://developers.openai.com/codex), [OpenCode](https://opencode.ai), or any other from the [Agent Client Protocol](https://agentclientprotocol.com) registry. ForeLens finds the ones you have, and installs the others and opens their sign-in at a click. The account or key is set in the agent. |
| An Orime Token API key | For generating pictures, sound and video. Everything up to the previz works without one. |

### Run it

```bash
git clone https://github.com/orime-org/forelens.git
cd forelens
corepack enable
pnpm install --frozen-lockfile
pnpm exec install-electron
pnpm dev
```

On the first start, choose Claude or ChatGPT as the one who does the work, and where projects are stored. **Look at the sample first** opens a short film with three scenes.

To build an app you can open like any other (Mac with Apple silicon), run `pnpm package`; it is written to `release/ForeLens.app`.

## Your files stay with you

Every project is an ordinary folder on your computer, holding its scenes, 3D models, sounds, conversations and generated videos. The Orime Token API key is stored encrypted on your computer. Two things leave it: what the agents read goes to the model behind the agent you chose, on the account or key you gave it, and an agent without a web search of its own searches with Bing or Google; and what is generated goes to Orime Token.

## Languages

The interface comes in five languages, and you can switch at any time in Settings: English, 简体中文, 繁體中文, 日本語 and 한국어. The crew answers in the language you write in.

## Not there yet

- Film music across scenes.
- Ready-made downloads for macOS, Windows and Linux.
- Stand-in voices for lines on Windows and Linux.

## For developers

ForeLens is written in TypeScript with Electron, React and Three.js.

| Command | What it does |
|---|---|
| `pnpm dev` | Runs the app and reloads it as you edit |
| `pnpm typecheck` | Checks the types |
| `pnpm test` | Runs the unit tests |
| `pnpm e2e` | Runs the end-to-end tests in the real app |
| `pnpm driver` | Fetches the driver with which agents operate other software (Mac with Apple silicon); `pnpm package` does it too |
| `pnpm package` | Builds `release/ForeLens.app` |

The rules for changing code are in [AGENTS.md](AGENTS.md), and the product and architecture documents (in Chinese) are in [docs/](docs/README.md). Bug reports and ideas are welcome in [Issues](https://github.com/orime-org/forelens/issues).

## License

[Apache License 2.0](LICENSE). Third-party software is listed in [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES).
