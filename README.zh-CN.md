# ForeLens

[English](README.md) · 简体中文 · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

**先看见，再生成。**

ForeLens 是一款开源的 AI 影视创作桌面应用。你带来一个想法或一份剧本，一组 AI Agent 会把它拆成一场场戏，用简单的 3D「白模」搭出来，再用虚拟摄影机拍给你看。你边看边提修改意见，满意之后才生成真实视频。

视频模型每试一次都要花钱。在白模里挪演员、换机位、改台词都不用生成视频，所以先在这里把戏定下来。

![ForeLens 工作区：左边是剧组，中间是 3D 场景，下面是时间轴](docs/images/workspace-zh-CN.png)

> **早期版本（0.0.1）。** 从想法到真实视频的流程已经走通，功能还在频繁变化。还缺什么见[还没做的](#还没做的)。

## 能做什么

| 步骤 | 做什么 |
|---|---|
| 从任何素材开始 | 写一个想法，或者拖进剧本、图片和其他文件，输入 `@` 就能点名其中一个 |
| 和剧组一起干活 | 编导写剧本、拆剧本、派活；视听搭场景、做道具，管光线、环境音和音乐，让每样东西在每一场都一样；摄制排走位、架机位、做视频；每个角色有一个演员。别的活可以自己加 Agent |
| 看预演 | 每场戏都在 3D 里播放，有演员、运镜和剪辑。可以从任意机位看，也可以自由移动视角 |
| 看时间轴 | 每个演员的动作各占一行，他的对白和旁白就在下面。灯光、音效、音乐各有自己的行 |
| 听台词 | 在 macOS 上，台词由电脑自带的语音念出来，不同的人尽量用不同的声音，不花钱 |
| 提修改意见 | 点画面、剧本里的一句话或时间轴上的一块，写下要改什么，Agent 去改 |
| 提前发现问题 | ForeLens 按物理规则检查动作，比如走得太快、人站进了桌子里，并在时间轴上标出来 |
| 生成真实视频 | 摄制录下白模视频，连同你的参考图交给视频模型。每一场做出来的东西都在「结果展示」里，哪里要改就在上面批注 |
| 用代码渲染镜头 | 片名、图表、屏幕画面和抽象特效不需要视频模型。在分镜下面选「代码渲染」，摄制就写一个网页，用这场戏自己的机位一帧一帧画出来。不花钱，做好后按镜头顺序和其他片段接在一起。 |

## 开始使用

目前还没有安装包，需要从源码运行。

### 需要准备

| 项 | 要求 |
|---|---|
| 电脑 | 在 Apple 芯片的 Mac 上开发和使用；自动检查也会在 Windows 和 Linux 上启动应用 |
| Node.js | 24 或更高版本 |
| AI Agent | 剧组靠它干活，用你自己的：[Claude Code](https://code.claude.com/docs)、[Codex](https://developers.openai.com/codex)、[OpenCode](https://opencode.ai)，或 [Agent Client Protocol](https://agentclientprotocol.com) 名单里的其他 Agent。本机已经装了的，ForeLens 能认出来；没装的，点一下就能安装和登录。用谁家的账号或 key，在 Agent 自己里面设置 |
| Orime Token API key | 生成图片、声音和视频要用，做预演不需要 |

### 运行

```bash
git clone https://github.com/orime-org/forelens.git
cd forelens
corepack enable
pnpm install --frozen-lockfile
pnpm exec install-electron
pnpm dev
```

第一次打开时，选择由 Claude 还是 ChatGPT 来干活，以及项目存在哪里。点**先看示例**可以打开一部有三场戏的短片。

想要一个能直接双击打开的应用（Apple 芯片的 Mac），运行 `pnpm package`，应用会生成在 `release/ForeLens.app`。

## 文件都在你自己的电脑上

每个项目就是电脑上的一个普通文件夹，场景、3D 模型、声音、对话和生成的视频都在里面。Orime Token API key 加密保存在本机。会离开电脑的有两样：Agent 读到的内容，通过你给它的账号或 key 发给它背后的模型，自己没有搜索的 Agent 查网页时用 Bing 或 Google；要生成的内容，发给 Orime Token。

## 语言

界面支持五种语言，随时可以在设置里切换：English、简体中文、繁體中文、日本語、한국어。你用什么语言说话，剧组就用什么语言回答。

## 还没做的

- 贯穿多场戏的配乐
- macOS、Windows、Linux 的现成安装包
- Windows 和 Linux 上的台词临时配音

## 开发

ForeLens 用 TypeScript 编写，基于 Electron、React 和 Three.js。

| 命令 | 作用 |
|---|---|
| `pnpm dev` | 运行应用，改代码后自动刷新 |
| `pnpm typecheck` | 类型检查 |
| `pnpm test` | 单元测试 |
| `pnpm e2e` | 在真实应用里跑端到端测试 |
| `pnpm package` | 打包出 `release/ForeLens.app` |

改代码的规则见 [AGENTS.md](AGENTS.md)，产品和架构文档见 [docs/](docs/README.md)。欢迎到 [Issues](https://github.com/orime-org/forelens/issues) 报告问题、提想法。

## 许可证

[Apache License 2.0](LICENSE)。第三方软件列在 [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES)。
