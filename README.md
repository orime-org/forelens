# ForeLens

English · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

**See before you generate.**

ForeLens is an open-source desktop app for making films with AI. You bring an idea or a script. A crew of AI agents writes it out, builds every scene in simple 3D and films it with virtual cameras. You watch, ask for changes, and then each scene becomes real video that follows what you saw.

**[Download](#download)** · [From an idea to a film](#from-an-idea-to-a-film) · [Run from source](#run-from-source)

![The same shots twice: the 3D preview on the left, the finished video on the right](docs/images/preview-and-film.webp)

*The same shots in the 3D preview (left) and in the finished video (right), from a short film made in ForeLens.*

## Why 3D comes first

Told only in words, a video model decides for itself where people stand, how the camera moves and how long everything takes, and it decides anew on every try. ForeLens settles this beforehand in a simple 3D scene, the "white model". Move an actor, change a camera or rewrite a line there and watch it again at once. The video model then gets a recording of the white model to follow, together with pictures of your characters, places and props.

## Download

Get the newest version from the **[releases page](https://github.com/orime-org/forelens/releases/latest)**.

| Your computer | File |
|---|---|
| Mac with Apple silicon (M1 or later), macOS 13 or later | `mac-arm64.dmg` |
| Mac with an Intel processor, macOS 13 or later | `mac-x64.dmg` |
| Windows, 64-bit | `.exe` |
| Ubuntu or Debian, 64-bit | `.deb` |
| Other Linux, 64-bit | `.AppImage` |

To see which Mac you have, open the Apple menu and choose **About This Mac**: it names an Apple chip or an Intel processor.

The installers do not carry a paid signing certificate yet, so your system stops ForeLens the first time. On a Mac:

1. Open the `.dmg` and drag **ForeLens** into **Applications**.
2. Open ForeLens. macOS says it cannot check it for malicious software: choose **Done**, not **Move to Trash**.
3. Go to **System Settings → Privacy & Security**, scroll down to **Security**, and choose **Open Anyway**. The button is there for about an hour after step 2.
4. Confirm with **Open** and your login password. From then on it opens as any other app.

On Windows, choose **More info**, then **Run anyway**.

On the first start, **Look at the sample first** opens a short film with three scenes. It needs no account. To make your own film you need:

| What | For |
|---|---|
| An AI agent | The crew works through one of yours: [Claude Code](https://code.claude.com/docs), [Codex](https://developers.openai.com/codex), [OpenCode](https://opencode.ai), or any other from the [Agent Client Protocol](https://agentclientprotocol.com) registry. ForeLens finds the ones you have, and installs the others and opens their sign-in at a click. |
| An Orime Token API key | For generating pictures, sound and video. Everything up to the 3D preview works without one. |

> **Early version.** The way from an idea to a finished film works, and things still change from week to week. [What is not there yet](#not-there-yet) lists the gaps.

## From an idea to a film

![The ForeLens workspace: the crew on the left, the scene in 3D, and the timeline below](docs/images/workspace-en.png)

| Step | What happens | Your part |
|---|---|---|
| 1. Write | The Director turns your idea, script, pictures or other files into a script, a plan for the look and sound, and a storyboard. | Read them, pin notes on any line, and approve them |
| 2. Design | Every character, place, important prop and voice gets one base picture or recording that all scenes use. | Look, and say what should be different |
| 3. Stage | Each scene is built in 3D with its actors, lights, moving cameras and cuts. | Watch it, look through any camera or fly around, and ask for changes |
| 4. Film | Each scene becomes a 480p sample that follows the white model. Scenes that do not wait for each other are made at the same time. | Watch the samples and pin notes on the picture |
| 5. Put together | The scenes are joined, with music, ambience and subtitles. | Approve the whole film |
| 6. Finish | Turn the film into HD, or carry on in your editing software. | Say so whenever you want it |

## What makes it different

- **A crew with duties.** The Director looks after the story, Look & sound after everything seen and heard that is not a person, Filming makes the scenes, and every character has an actor who checks their own part. You can add agents for anything else.
- **Nobody passes their own work.** At every stage an agent that took no part looks for mistakes. Pictures, samples and the whole film are looked at by three, and a fourth confirms what they found.
- **People and places stay the same.** When a base picture changes, everything made from it is listed, made again and checked.
- **Mistakes show up in 3D.** Walking too fast or standing inside a table is marked on the timeline before any video is made.
- **Point at what you mean.** Click the picture, a line of the script or a block on the timeline, and write what should change.
- **Shots drawn by code.** Titles, charts, screens and abstract effects are drawn frame by frame with the scene's own camera, without a video model.
- **On to your editor.** Export an MP4 with subtitles in one or two languages, or a project for JianYing, CapCut, Premiere Pro, DaVinci Resolve, Final Cut Pro or OpenTimelineIO with shots, dialogue, sounds and music on tracks of their own.
- **Your own tools.** Connect MCP servers once and the whole crew can use them. On a Mac, agents can also operate other software, each one only after you allow it.

The interface comes in English, 简体中文, 繁體中文, 日本語 and 한국어. The crew answers in the language you write in.

## Your files stay with you

Every project is an ordinary folder on your computer, holding its scenes, 3D models, sounds, conversations and generated videos. The Orime Token API key is stored encrypted on your computer.

Two things leave it. What the agents read goes to the model behind the agent you chose, on the account or key you gave it; an agent without a web search of its own searches with Bing or Google. What is generated goes to Orime Token.

The crew works in the project folder and asks you before it uses anything else of yours. How firmly the system holds the agents' commands to that depends on the agent:

| System | Claude Code | Codex |
|---|---|---|
| macOS | Only the project folder | Only the project folder |
| Windows | No limit by the system: commands go by your own Claude Code settings | Only the project folder, once an administrator has agreed the first time. Without that, commands change only the project but can read other files |
| Linux | Only the project folder; needs `bubblewrap` and `socat` installed | Only the project folder |

With any other agent, ForeLens asks you before each command.

## Not there yet

- Signed installers.
- Stand-in voices that read the lines in the 3D preview on Windows and Linux. On a Mac the computer's own voices do it.
- Agents operating other software on Windows and Linux.

## Run from source

You need Node.js 24 or later.

```bash
git clone https://github.com/orime-org/forelens.git
cd forelens
corepack enable
pnpm install --frozen-lockfile
pnpm exec install-electron
pnpm dev
```

| Command | What it does |
|---|---|
| `pnpm dev` | Runs the app and reloads it as you edit |
| `pnpm typecheck` | Checks the types |
| `pnpm test` | Runs the unit tests |
| `pnpm e2e` | Runs the end-to-end tests in the real app |
| `pnpm package` | Builds the app for your system into `release/` |
| `pnpm package --installers` | Builds the installers for your system into `release/` |

ForeLens is written in TypeScript with Electron, React and Three.js. The rules for changing code are in [AGENTS.md](AGENTS.md), and the product and architecture documents (in Chinese) are in [docs/](docs/README.md). Bug reports and ideas are welcome in [Issues](https://github.com/orime-org/forelens/issues).

## License

[Apache License 2.0](LICENSE). Third-party software is listed in [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES).
