# ForeLens

[English](README.md) · 简体中文 · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

**先看见，再生成。**

ForeLens 是一款开源的 AI 影视创作桌面应用。你带来一个想法或一份剧本，一组 AI Agent 把它写成剧本，用简单的 3D 搭出每一场戏，再用虚拟摄影机拍给你看。你边看边提修改意见，满意之后，每场戏照着你看到的样子生成真实视频。

**[下载](#下载)** · [从想法到成片](#从想法到成片) · [从源码运行](#从源码运行)

![同样的镜头放在一起：左边是 3D 预演，右边是成片](docs/images/preview-and-film.webp)

*同样的镜头，左边是 3D 预演，右边是成片。出自一部用 ForeLens 做的短片。*

## 为什么先搭 3D

只用文字描述，人站在哪、镜头怎么动、每个动作多长，都由视频模型自己决定，而且每次生成都重新决定一遍。ForeLens 先在一个简单的 3D 场景里把这些定下来，这个场景叫「白模」。挪演员、换机位、改台词都在白模里做，改完马上能看。定好以后，再把白模录成视频，连同角色、场景、道具的图片一起交给视频模型照着拍。

## 下载

到 **[发布页](https://github.com/orime-org/forelens/releases/latest)** 下载最新版。

| 你的电脑 | 文件 |
|---|---|
| Apple 芯片（M1 及以后）的 Mac，macOS 13 或更高版本 | `mac-arm64.dmg` |
| Intel 芯片的 Mac，macOS 13 或更高版本 | `mac-x64.dmg` |
| Windows，64 位 | `.exe` |
| Ubuntu 或 Debian，64 位 | `.deb` |
| 其他 Linux，64 位 | `.AppImage` |

不知道自己的 Mac 是哪种芯片，点左上角苹果菜单里的**关于本机**，上面写着 Apple 芯片还是 Intel 处理器。

安装包还没有付费的签名证书，所以第一次打开时系统会先拦一下。在 Mac 上这样打开：

1. 打开 `.dmg`，把 **ForeLens** 拖进**应用程序**。
2. 打开 ForeLens。系统会说无法检查它是不是包含恶意软件，点**完成**，不要点**移到废纸篓**。
3. 打开**系统设置 → 隐私与安全性**，往下滚到**安全性**，点**仍要打开**。这个按钮在第 2 步之后大约一小时内有。
4. 再点**打开**，输入开机密码。以后就能直接打开了。

Windows 上，点**更多信息**，再点**仍要运行**。

第一次打开时，点**先看示例**可以看一部有三场戏的短片，不需要任何账号。做自己的片子需要：

| 项 | 说明 |
|---|---|
| AI Agent | 剧组靠它干活，用你自己的：[Claude Code](https://code.claude.com/docs)、[Codex](https://developers.openai.com/codex)、[OpenCode](https://opencode.ai)，或 [Agent Client Protocol](https://agentclientprotocol.com) 名单里的其他 Agent。本机已经装了的，ForeLens 能认出来；没装的，点一下就能安装和登录 |
| Orime Token API key | 生成图片、声音和视频要用，做 3D 预演不需要 |

> **早期版本。** 从想法到成片的流程已经走通，功能还在频繁变化。还缺什么见[还没做的](#还没做的)。

## 从想法到成片

![ForeLens 工作区：左边是剧组，中间是 3D 场景，下面是时间轴](docs/images/workspace-zh-CN.png)

| 步骤 | 做什么 | 你要做的 |
|---|---|---|
| 1. 写 | 编导把你的想法、剧本、图片或其他文件写成剧本、视听方案和分镜 | 看一遍，在任何一句话上批注，认可 |
| 2. 定样子 | 每个角色、场景、重要道具和声音各有一份基准图或录音，所有场次都用它 | 看一看，说哪里要改 |
| 3. 搭白模 | 每场戏在 3D 里搭好，有演员、灯光、运镜和剪辑 | 播放来看，可以换机位、自由移动视角，提修改意见 |
| 4. 拍样片 | 每场戏照着白模生成 480p 样片，互不等待的场次同时做 | 看样片，在画面上批注 |
| 5. 合成整片 | 各场接起来，加上配乐、环境音和字幕 | 认可整片 |
| 6. 收尾 | 转成高清，或者到剪辑软件里接着剪 | 想做的时候说一声 |

## 有什么不一样

- **剧组各有分工。** 编导管故事，视听管人以外看得见、听得见的一切，摄制负责拍，每个角色有一个演员检查自己的戏。别的活可以自己加 Agent。
- **自己做的不能自己说了算。** 每个环节都由一个没参与的 Agent 来挑错。图片、样片和整片由三个 Agent 分头看，第四个核实他们挑出的问题。
- **人和场景前后一致。** 基准图一换，用到它的东西会全部列出来，重做，再检查。
- **错误在 3D 里就能发现。** 走得太快、人站进桌子里，在生成视频之前就会标在时间轴上。
- **哪里不对点哪里。** 点画面、剧本里的一句话或时间轴上的一块，写下要改什么。
- **用代码画镜头。** 片名、图表、屏幕画面和抽象特效不需要视频模型，用这场戏自己的机位一帧一帧画出来。
- **接着去剪辑软件里剪。** 可以导出带一种或两种语言字幕的 MP4，也可以导出剪映、CapCut、Premiere Pro、DaVinci Resolve、Final Cut Pro 或 OpenTimelineIO 的工程，镜头、对白、音效、音乐各在自己的轨道上。
- **接上你自己的工具。** MCP 服务添加一次，整个剧组都能用。在 Mac 上，Agent 还能操作其他软件，每个软件都要你先同意。

界面支持 English、简体中文、繁體中文、日本語、한국어。你用什么语言说话，剧组就用什么语言回答。

## 文件都在你自己的电脑上

每个项目就是电脑上的一个普通文件夹，场景、3D 模型、声音、对话和生成的视频都在里面。Orime Token API key 加密保存在本机。

会离开电脑的有两样。Agent 读到的内容，通过你给它的账号或 key 发给它背后的模型；自己没有搜索的 Agent 查网页时用 Bing 或 Google。要生成的内容，发给 Orime Token。

剧组只在项目文件夹里干活，要用你的其他文件会先问你。系统能把 Agent 运行的命令限制到什么程度，要看用的是哪个 Agent：

| 系统 | Claude Code | Codex |
|---|---|---|
| macOS | 只能碰项目文件夹 | 只能碰项目文件夹 |
| Windows | 系统没有限制，按你自己的 Claude Code 设置放行 | 第一次用时由管理员同意一次，之后只能碰项目文件夹；没有同意的话，只能改项目里的文件，但读得到其他文件 |
| Linux | 只能碰项目文件夹，需要先装 `bubblewrap` 和 `socat` | 只能碰项目文件夹 |

用其他 Agent 时，每条命令 ForeLens 都会先问你。

## 还没做的

- 带签名的安装包
- Windows 和 Linux 上，3D 预演里的台词临时配音。Mac 上由电脑自带的语音来念
- Windows 和 Linux 上，Agent 操作其他软件

## 从源码运行

需要 Node.js 24 或更高版本。

```bash
git clone https://github.com/orime-org/forelens.git
cd forelens
corepack enable
pnpm install --frozen-lockfile
pnpm exec install-electron
pnpm dev
```

| 命令 | 作用 |
|---|---|
| `pnpm dev` | 运行应用，改代码后自动刷新 |
| `pnpm typecheck` | 类型检查 |
| `pnpm test` | 单元测试 |
| `pnpm e2e` | 在真实应用里跑端到端测试 |
| `pnpm package` | 打包出当前系统能用的应用，放在 `release/` |
| `pnpm package --installers` | 打包出当前系统的安装包，放在 `release/` |

ForeLens 用 TypeScript 编写，基于 Electron、React 和 Three.js。改代码的规则见 [AGENTS.md](AGENTS.md)，产品和架构文档见 [docs/](docs/README.md)。欢迎到 [Issues](https://github.com/orime-org/forelens/issues) 报告问题、提想法。

## 许可证

[Apache License 2.0](LICENSE)。第三方软件列在 [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES)。
