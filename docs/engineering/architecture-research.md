# ForeLens 调研与架构方案（草案）

依据：[requirements.md](requirements.md) 第 1 节的 12 项要求。调研日期 2026-12-10；仓库许可证、星数、最后推送时间用 `gh api` 当天查过，模型能力只认官方文档。标「待验证」的结论没有拿到直接证据，列在第 15 节的 spike 里。

## 1. 结论

| 项 | 方案 | 主要依据 |
|---|---|---|
| 桌面壳 | Electron + React + TypeScript | 三个平台同一个 Chromium，WebGL/WebGPU、H.264 解码表现一致；Node 主进程直接管子进程和 MCP |
| 三维引擎 | Three.js 做实时预览和白模导出（同一个渲染器）；Blender 作为可选外部程序做重型导入 | Three.js 生态 MIT；能在应用内画多机位；Blender 调用脚本必须 GPL，只能单独成组件 |
| 模型接入 | Coding Agent 用用户自己装、自己登录的，账号或 key 由用户在 Agent 里设置。图像、视频、声音生成走我们的 gateway，地址和 key 在设置页填，或由环境变量 `ORIME_BASE_URL`、`ORIME_API_KEY` 配置 | Anthropic 法务页允许终端用户用自己的订阅凭据登录原版 Claude Code；OpenAI 的 Sign in with ChatGPT 允许开源本地应用使用用户的 ChatGPT 套餐（第 7 节） |
| Agent 接入 | ForeLens 调用 Claude Code（用户自己安装的原版 `claude` 程序）、Codex（`codex app-server`）和 Agent Client Protocol 名单里的其他 Agent | 都有流式输出、取消、逐次审批；名单里的 Agent 说同一种协议，接一次就都能用 |
| 场景真相源 | 我们自己的 JSON 项目格式（zod 定义，稳定 ID、整数帧时间） | [requirements.md](requirements.md) 第 5 节要求的稳定 ID、确认状态、来源追溯，现成格式都不带 |
| 交换格式 | 导出剪辑工程：剪映和 CapCut 草稿、FCP7 XML（Premiere Pro、DaVinci Resolve）、FCPXML（Final Cut Pro）、OTIO，都从同一张剪辑表写出（`src/shared/edit-plan.ts`、`src/main/edit-files`，写法参照 MIT 的 OpenFilm）；glTF/GLB（几何、机位动画）、USD（可选）、Fountain（剧本导入） | 各自是行业通行格式 |
| Agent 分工 | 四个种类：编导、摄制、演员、通用。新建项目时有一个编导和一个摄制；编导拆完剧本，每个有名字的角色加一个演员；用户可以加任何种类，每种几个都行，可以改名，写明每个 Agent 负责什么。只有编导派活；每个 Agent 只能写自己名下的数据 | FilmAgent、MovieAgent 的剧组分工；breatic 项目页的 Agent 栏（名字、头像、角色模板） |
| 剧本显示 | React 直接按剧本格式排版；剧本、视听方案、分镜都由编导写，用户选中文字写批注 | 第 9.1 节 |
| Asset Analyzer | 按镜头采样帧，渲染 ID 缓冲（每个实体一种颜色），算出每个镜头出现了哪些人物和道具；出现的给它那一整张参考图 | 已核实的同类项目都没做这一步，这是 ForeLens 的差异点 |
| Prompt Compiler | 中间表示（带类型和优先级的参考槽位），按所选模型的上限裁剪、改写成它的引用写法；每件事用哪个模型写死在程序里，视频用 Seedance 2.5 | 用户不选模型，Agent 也不能换 |
| 可复用代码 | 主程序从头写；搬用 Blockout 的布景、道具、运镜和镜头光学（Apache-2.0，同技术栈）；借鉴 Kunpeng Director 的锁定做法与 MCP 工具面（MIT）；Continuity Studio 的模型配置与参考清单格式（Apache-2.0） | 第 4 节 |

## 2. 两个主打方向由谁承担

两个方向的产品定义见 [../product/vision.md](../product/vision.md) 第 2 节。

| 方向 | 方案里由谁承担 |
|---|---|
| 一次生成到位，不抽卡 | Agent 剧组（第 9 节）+ Asset Analyzer（第 10 节）+ Prompt Compiler（第 11 节） |
| 视频一直往下延长 | 一场接一场（第 12 节）：中间世界的状态跨场延续，上一场的结尾就是下一场的开头 |

## 3. 产品核心循环

```
用户输入剧情和素材
        ↓
Agent 搭中间世界（场景 JSON + 动作 + 机位）
        ↓
多机位同步预览（Three.js）
        ↓
用户反馈 → Agent 局部修改（锁定的部分不动）
        ↓
用户确认预演
        ↓
Asset Analyzer：这个镜头需要哪些参考、缺哪些
        ↓
补齐缺失素材：报价、用户确认、生成参考图、用户看过
        ↓
Prompt Compiler：中间表示 → 具体模型请求
        ↓
报价、用户确认
        ↓
调用视频模型（或导出生成方案），结果回到项目
```

[requirements.md](requirements.md) 第 1 节要求「先完成创作闭环」。MVP 的每个阶段都要让这条循环至少走通一次，再加深单个模块。

## 4. 现有项目

| 项目 | 许可证 | 星数 / 最后推送 | 实际做什么 | ForeLens 怎么用 |
|---|---|---|---|---|
| [Blockout](https://github.com/wassermanproductions/blockout) | Apache-2.0 | 251 / 2026-08-05 | Electron + React + Three.js + TypeScript 桌面应用；真实镜头光学、按走位点编排、一个场景多个镜头各有相机、194 种人物动作、39 种经典运镜、确定性导出；自带 MCP server，Claude Code 和 Codex 可驱动；「生成器配置」按模型写时长、分辨率、参考方式和提示词模板；导出参考视频、深度图、走位点截图和按模型定制的提示词；项目文件是 JSON | S12 已读完代码：不当底座，搬用布景、道具、运镜和镜头光学，理由见第 4.1 节 |
| [CozyClay](https://github.com/HaD0Yun/CozyClay) | AGPL-3.0 | 1943 / 2026-12-10 | 浏览器应用（React、react-three-fiber、three-mesh-bvh）；Agent 搭场景、编动作并检查脚踩地和手拿住东西；导出把白模人偶隐藏掉、只留机位和走位的参考视频和逐镜头提示词，演示用 Seedance 2.5 | 同类里最活跃；只学做法，尤其「隐藏人偶的参考视频」，放进 S6 对比 |
| [ATAS](https://github.com/ziplab/ATAS) | MIT | 285 / 2026-11-03 | 研究代码：剧本编译成镜头请求，每个镜头从同一个世界状态投影生成，保证跨镜头一致 | 学它的世界状态编译做法，用于一场接一场 |
| [Kunpeng Director](https://github.com/pengfeiqiao/kunpeng-director) | MIT | 59 / 2026-07-15 | 白模预演：24fps 关键帧、56 种动作模板、28 种运镜、锁定、撤销、导出 MP4；15 个 MCP 工具（`director_get_state`、`director_apply_camera`、`director_set_lock`、`director_validate` 等） | 借鉴工具面设计：稳定 ID、整数帧的工具参数、Agent 必须遵守的人工锁定、校验工具。`core` 不搬：同样一个镜头一台相机，存的时间是浮点秒，自带测试 9 项 |
| [Continuity Studio](https://github.com/momorzq-oss/Continuity-Studio) | Apache-2.0 | 2 / 2026-09-03 | 规划和提示词工具，没有 3D；每个平台一份模型配置（如 `seedance_2_5.json` 写参考上限、首尾帧、`@Image {position}`），每个序列出 `reference_manifest.json` | 复用模型配置和参考清单格式 |
| [framewright](https://github.com/raydeStar/framewright) | MIT | 11 / 2026-12-09 | .NET 后端的分镜审批台，镜头合约冻结成「生成包」，记录每次生成附带了哪些参考 | 借鉴生成包和审批记录 |
| [shotblock](https://github.com/shanghaicellcenter/shotblock) | 无许可证 | 6 / 2026-06-11 | 浏览器 3D 站位、真实镜头数学、180° 规则检查、5 机位对话覆盖、正侧背转身渲染 | 只学思路，代码不能用 |
| [CodeV](https://codev-project.github.io/)（[代码](https://github.com/robingg1/CodeV)） | 无许可证；渲染模型闭源 | 49 / 2026-12-08 | 6 个角色的 Harness；人物时间表和相机时间表分开、共用一个时钟；Verifier 同时看运行元数据和渲染预览；用元数据（可见性、朝向、动作时间）改写提示词 | 只学方法；它的可见性和朝向元数据正是 Asset Analyzer 的原料 |
| [mcp-for-blender](https://github.com/ahujasid/mcp-for-blender)（原名 blender-mcp） | GPL-3.0 | 38158 / 2026-12-08 | `execute_blender_code`、`look`（多角度截图）、`get_scene_info` 等 12 个工具 | 「Agent 写代码、截图自查」的标准做法；只能作为单独程序调用 |
| [reference-asset-compiler](https://github.com/raydeStar/reference-asset-compiler) | MIT | 52 | 参考图转带绑定的 GLB | 不用：预演里每个人用同一个自带动作的人形，按颜色和身高区分 |
| [Intangible](https://www.intangible.ai/) | 商业、云端 | — | Agent 写场景代码、摆相机构图，提供 MCP | 最接近的商业产品；文档没写参考素材分析 |
| LTX Studio、Katalist | 商业 | — | 剧本转分镜、角色一致性 | 只学流程，没有 3D 预演 |
| [VideoClaw](https://github.com/HITsz-TMG/VideoClaw)（原 FilmAgent） | MIT | 1.9k | 剧本 → 分镜 → 参考图 → 视频 | 阶段划分可参考 |
| [Video-Coder](https://arxiv.org/abs/2611.09894)（[代码](https://github.com/CYWang735/Video-Coder)） | 无许可证 | 124 / 2026-11-13 | 论文：训练一个 9B 模型写 Blender Python 搭场景，渲染成「未上材质的灰色黏土、固定分辨率和帧率，只带结构和运动」的白模视频，交给固定的视频模型生成，结构和运动跟白模、样子跟提示词；物理类评测分数提高 | 证明白模只管结构和运动、样子交给提示词这条路成立；只有一台相机，没测切镜头和参考图；代码没有许可证，只学方法 |
| [VibeVideoAgent](https://arxiv.org/abs/2611.34237) | 没有公开代码 | — | 论文（可灵团队）：给 Claude Code、Codex 加 7 个 MCP 工具，让一个通用 Coding Agent 在做视频的过程中逐条对照需求检查画面和声音；画面和声音不进 Agent 的上下文，由单独的看图模型返回带时间点和画面位置的结论 | 学它的检查方式：编导核实、各 Agent 截图自查时，画面交给单独的看图调用，只把结论交回 Agent；它只有一个 Agent，不涉及剧组分工 |
| [Coda-DaVinci](https://arxiv.org/abs/2611.26595)（[代码](https://github.com/FrankYang-17/Coda)） | 非商用学术许可证 | 69 / 2026-12-02 | 论文（南京大学、可灵等）：Agent 用 Blender 搭 3D 代理画面引导 Seedance 2.5 生成；人物用最粗的代理，环境和结构物用中等精度，四肢动作交给视频模型；看过代理画面的 Coding Agent 自己写生成提示词，比交给外部改写更好；一个主 Agent 统筹，可把建模分给子 Agent，另有独立的验收 Agent | 跟 S6 的结论一致（人用立柱、动作交给模型）；它的数据里人物动作多的镜头，代理引导会降低自然度，要按镜头选用白模还是直接生成；代码不能商用，只学方法 |

已核实的项目里，没有一个能按机位推算「这个镜头需要哪些参考素材」，例如信件的正反两面。

这三篇论文对 ForeLens 的影响：

1. 白模的做法得到旁证：Video-Coder 和 Coda-DaVinci 都把白模当结构和运动的引导，样子交给提示词，人物用粗代理、动作交给视频模型。
2. 摄制 Agent 写提示词前要看渲染出来的白模画面：Coda-DaVinci 里，看过代理画面的 Agent 自己写的提示词效果最好。
3. 人物动作多的镜头要比较用白模和直接生成：Coda-DaVinci 的数据里，这类镜头加代理后自然度下降；S6 用立柱时没出现，放进 S13–S15 那一轮一起测。
4. 看画面的检查交给单独的看图调用：照 VibeVideoAgent，编导核实和截图自查时，画面不进 Agent 的上下文，只把结论交回。
5. Agent 分工：Coda-DaVinci 是一个主 Agent 加子 Agent 加独立验收，VibeVideoAgent 是单个 Agent；两篇都没有分部门的上下级，供 Agent 关系的决定参考。

### 4.1 为什么不拿 Blockout 当底座

版本 5.1.1（提交 `3f2d056`）的代码质量不差：TypeScript 严格模式、886 项单元测试全过、引擎不依赖界面。不合的是数据结构，都在核心处：

| ForeLens 要的 | Blockout 的做法 |
|---|---|
| 每台相机整场都在拍，摄制在画面里取舍 | 一个 Shot 只有一台在用的相机（`Shot.camera`），其余存在 `cameraBank` 里备用，播放和导出只认前者；涉及镜头和相机的代码分布在 16 个文件里 |
| 按 Task 撤销某个 Agent 的改动 | 撤销栈存整个项目的 JSON 快照，只能整体退回上一步 |
| 主进程写数据，按 Agent 身份和锁定检查 | 数据在界面进程的 store 里，控制接口不带身份，没有锁定 |
| 场与场连成一条线，下一场从上一场的结束状态开始 | Scene 之间没有关系 |
| 灯光随时间变化 | 一场一个静态的灯光预设 |
| 对白、音效、音乐分轨 | 没有声音 |
| 人物有挂点，手里能拿住信 | 人物由胶囊体拼成，没有挂点 |

能搬的是和界面无关的部分，已在一个独立页面里验证过布景、人物、动作数据和焦距换算可以脱离 Blockout 使用，四台相机同时渲染正常：

| 搬什么 | 文件 |
|---|---|
| 布景、道具、家具 | `src/renderer/viewport/builders.ts`、`src/engine/assets.ts` |
| 运镜 | `src/engine/camera-moves.ts` |
| 镜头光学（画幅、焦距换算、景别） | `src/engine/camera.ts` |

白模视频里的人用立柱加圆锥表示，预演里的人形用 Quaternius 的 Universal Animation Library（CC0，5.1 节），Blockout 的 194 个关节动作不搬。搬来的文件保留版权头，NOTICE 随应用发布，文档和「关于」页写明作者（Apache-2.0 第 4 条和它的 NOTICE）。

## 5. 三维执行环境

ForeLens 的白模视频是交给视频模型的参考，表达机位和空间关系，不是 3D 渲染引擎。完整引擎才有的能力（物理、碰撞、IK、骨骼动画）不自己写，需要时接现成库。

做同一件事的产品用的引擎：

| 产品 | 引擎 | 物理、动作从哪来 |
|---|---|---|
| [Blockout](https://github.com/wassermanproductions/blockout)（给 Seedance、可灵做参考的白模预演，Apache-2.0） | Electron + Three.js | 不用物理和 IK，人物姿态是时间的函数，逐帧可复现 |
| [Intangible](https://www.intangible.ai/answers/ai-storyboarding-previsualization)（AI 预演） | Three.js（网页） | 只摆位置和姿势 |
| [Storyboarder Shot Generator](https://github.com/wonderunit/storyboarder) | Electron + Three.js | IK 用第三方库 three-ik |
| Cine Tracer | Unreal | 引擎自带的数字人和自动摆姿 |
| [iClone](https://www.reallusion.com/iclone/) | 自研引擎 + NVIDIA PhysX | 买来的物理和 IK |
| [Unreal 预演](https://www.unrealengine.com/en-US/virtual-production) | Unreal | 引擎自带 |

带物理或 IK 的产品都取自引擎或现成库；专门给 AI 视频做参考的新产品（Blockout、Intangible）都用 Three.js。

候选引擎：

| 候选 | 嵌进自己的界面、多机位实时预览 | 导出帧与预览帧一致 | 现成的物理、IK、动画 | 许可 | 结论 |
|---|---|---|---|---|---|
| Three.js 加现成库 | 一个渲染器用 `setViewport`/`setScissor` 画多个机位，有[官方示例](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_multiple_elements.html) | 应用自己驱动每一帧，S1 实测 0 像素差 | 物理 [Rapier](https://rapier.rs/)（官方插件，跨平台可复现）；IK 只有 `CCDIKSolver`；骨骼动画（`AnimationMixer`）和 `DepthTexture` 是 three 本体自带的，`SkeletonUtils.retargetClip`、glTF 加载是官方插件 | three MIT，Rapier Apache-2.0 | 采用 |
| [Babylon.js](https://www.babylonjs.com/) | 多相机视口，嵌在 Electron 里 | 自己串导出（引擎自带的录制只能实时录 WebM） | 自带 Havok 物理（`@babylonjs/havok` 包内 LICENSE 为 MIT）、角色移动与碰撞、两节骨骼 IK、9.0 起的换骨架 | Apache-2.0 | 备选：能力一包齐全，同类 AI 预演产品没有先例 |
| [PlayCanvas](https://playcanvas.com/products/engine) | 多相机，嵌在 Electron 里 | 自己串导出 | 物理用 ammo.js；没有 IK 和换骨架 | MIT | 不采用：能力不全 |
| [Godot 4](https://godotengine.org/) | LibGodot 仍是试验，没有 Electron 绑定 | Movie Maker 帧准确，但 `--headless` 用空渲染器出不了画面 | 齐全（Jolt 物理、IK） | MIT | 不采用：界面要用它的界面系统重写，CI 上导不出画面 |
| [Unity 6](https://unity.com/) | 只有 Windows 能嵌入 | Unity Recorder 只能在编辑器里用 | 齐全（PhysX、换骨架） | 商业条款，非游戏用途由 Unity 认定是否为行业客户 | 不采用：许可风险，发布后的应用导不出 |
| [Unreal Engine 5](https://www.unrealengine.com/) | 没有嵌进 Electron 的官方方式，只有 Pixel Streaming | Movie Render Queue 能导出 | 最强（Chaos、IK Rig、Control Rig） | 专有 EULA，代码不能全部按 Apache-2.0 发布 | 不采用：与开源许可冲突 |
| [Blender](https://www.blender.org/) | 没有能嵌进第三方界面的视口 | `blender -b` 离线渲染最成熟，但与 Three.js 预览是两个渲染器 | 齐全（Bullet 刚体、IK、Child Of） | GPL；[官方 FAQ](https://www.blender.org/support/faq/)：调用 Blender Python API 的脚本发布时必须 GPL | 不做底座，以子进程调用做格式转换 |

结论：Three.js 是唯一引擎，预览和导出走同一个渲染器，保证「看到的就是导出的」；Three.js 没有的引擎能力（物理、碰撞、IK、骨骼动画、换骨架）需要时一律接现成库，物理用 Rapier（Apache-2.0，Three.js 官方插件 `RapierPhysics`），动画用官方插件，不自己写。白模只表达机位和空间关系，不做物理约束。Blender 由用户自行安装，ForeLens 以子进程调用，负责 FBX/USD 转 glTF，相关 bpy 脚本单独放进一个 GPL 组件。时间轴不用 theatre.js：它的编辑界面 `@theatre/studio` 是 AGPL-3.0-only，仓库 2024-08-14 后再没推送。时间轴数据模型自己定义，界面层只用 MIT 库。

### 5.1 预制白模

随应用一起发布，Agent 直接选用。每个预制件带真实尺寸、可变状态和挂点（椅子的坐点、杯子的握点、门的转轴），这样动作才能定位。

| 内容 | 来源 | 许可证 |
|---|---|---|
| 人物 | 白模视频里不用模型：立柱加圆锥，按真实身高，动作交给视频模型生成，白模只管位置、朝向和机位（S6 第 2 轮）。预演里是人形，头顶显示名字：走跑的步子按走过的距离算，坐下时臀部落在座位上，手伸到要拿或拿着的东西上；打电话、出拳、扔、倒下等 24 个动作按名字播放（`src/shared/acts.ts`），上半身和腿分开混合 | Universal Animation Library 1 和 2（Quaternius，CC0），`src/renderer/src/engine/assets/person.glb`、`acts.glb`（后者由 `scripts/pick-acts.mjs` 从原文件剪出） |
| 家具 | Kenney [Furniture Kit](https://kenney.nl/assets/furniture-kit)，140 件 | CC0 |
| 布景、车辆、其他道具 | [Blockout](https://github.com/wassermanproductions/blockout) 用代码生成的 50 多套布景和道具（它的 194 个关节动作不搬，见 4.1 节） | Apache-2.0，保留 NOTICE |
| 补充的模型 | [Poly Haven](https://polyhaven.com/license) | CC0 |

新增来源只收 CC0 或与 Apache-2.0 兼容、允许把原始文件放进开源仓库的素材。

## 6. 桌面壳

| 维度 | Electron | Tauri 2 |
|---|---|---|
| 渲染一致性 | 三个平台同一个 Chromium | macOS 用 WKWebView（WebGPU 要 macOS 26）、Linux 用 WebKitGTK（WebGPU 不支持、没人在做） |
| 视频解码 | 内置 FFmpeg，含 H.264 | Linux 播 H.264 要用户装 `gst-libav` |
| Node 生态 | 主进程直接用 MCP SDK、Agent SDK、Codex SDK | Node 代码要编成 sidecar 二进制 |
| 体积 | 大 | 小 |
| 先例 | AionUi（Apache-2.0）、Crystal（MIT） | opcode（AGPL）、CodexMonitor（MIT），都只显示文字 |

结论：Electron。ForeLens 本来就要管理几十 GB 到 TB 的素材，安装包体积不是主要矛盾；三个平台实时 3D 和视频预览一致才是。

多语言和明暗照 breatic 的做法：界面文字全部放在 `locales/<code>.json`（en、zh-CN、zh-TW、ja、ko），用 ICU 消息格式，代码里不写死任何界面文字；语言名用各自母语显示。明暗有浅色、深色、跟随系统三档，跟随系统时由 Electron 的 `nativeTheme.themeSource = 'system'` 读系统设置，界面颜色全部走 CSS 变量，两套配色各一份。预演的 3D 画面不跟着换色。

## 7. Coding Agent 接入

### 7.1 Claude Code

- ForeLens 启动用户自己安装的原版 `claude` 程序，用它的非交互流式模式（`claude -p --output-format stream-json`）收发消息；用户在 Claude Code 里自己登录会员账号，ForeLens 不碰凭据。用 `claude auth status` 看有没有登录；没装时点「安装」运行官方安装脚本，没登录时点「登录」运行 `claude auth login`，在浏览器里完成。
- Claude Code 走 API key 的接法（没有接入）：配自己的 Anthropic API key，或把 `ANTHROPIC_BASE_URL` 指向我们的 gateway、`ANTHROPIC_AUTH_TOKEN` 设为 gateway key，走 gateway 的 `/v1/messages`（Claude Code 官方支持经 `ANTHROPIC_BASE_URL` 接 LLM gateway，见 [文档](https://code.claude.com/docs/en/llm-gateway.md)）。设置页填的 key 用 Electron 的 `safeStorage` 加密存在本机。
- 审批、工作目录、MCP 用命令行参数和项目配置传入（审批走 `--permission-prompt-tool` 或 PermissionRequest hook）；每个 Agent 一个独立会话（第 9.2 节），在 S7 里验证。
- 隔离（`src/main/agent-limits.ts`）：用 `--settings` 打开 Claude Code 的沙箱，命令能访问所有网站，沙箱里的命令直接运行（Linux 上要先装 `bubblewrap` 和 `socat`）；`blockReadsOutsideWorkingDirectories` 和 `blockWritesOutsideWorkingDirectories` 让命令和读写文件的工具都只碰项目文件夹，另外放行 PATH 上装在个人文件夹里的程序和系统临时文件夹。原生 Windows 没有命令沙箱，命令按用户自己的设置审批。

### 7.2 Codex

- 用 `codex app-server`：stdio 上的 JSON-RPC 2.0；`thread/start`、`thread/resume`、`turn/start`。
- 接着旧对话时，`thread/resume` 传的 `developerInstructions` 不会马上进对话，要等对话太长、自动压缩时才换上；说明变了就用 `thread/inject_items` 补一条 developer 消息（codex-cli 0.180.0 实测）。Claude Code 同样一直用第一次的说明，压缩后才换，启动时加 `--system-prompt-snapshot off` 才每次重读（2.1.358 实测）。
- 会员账号：没装时点「安装」运行官方安装脚本，没登录时点「登录」运行 `codex login`，在浏览器里完成；ForeLens 不碰凭据。
- 用别家 key 的用户：在自己的 `~/.codex/config.toml` 里配 provider。`account/read` 返回有账号，或 `requiresOpenaiAuth` 为 false，都算能用。
- 权限用自定义的 permission profile（`src/main/agent-limits.ts`，继承 `:workspace`，用 `-c` 传入，盖过用户自己的 `sandbox_mode`）：能联网，只能写项目文件夹；个人文件夹和外接磁盘里，除了通往项目的那条路径和装着程序的文件夹，其余都读不到。逐项关闭时每条命令会变慢（约 200 项多 0.4 秒），macOS 和 Windows 上超过 300 项、Linux 上超过 1000 项改为整个关闭，这时 Node 运行文件会失败。Windows 用 Codex 自己的沙箱（`src/main/codex-sandbox.ts`）：第一次用之前装好 `elevated`，Windows 请管理员同意一次，限制跟其他系统一样；装不上就用 `unelevated`，只限制写。`approvalPolicy` 是 `never`：能做的直接做，做不了的直接失败。
- Codex 自己能不能搜索，要看用户的账号或 provider，所以 ForeLens 的工具服务给每个 Agent 都提供 `web_search` 和 `read_web_page`（`src/main/web.ts`），说明里写明自己有搜索就用自己的：在隐藏的沙箱窗口里打开 Bing（不行就 Google）和网页，读出文字；窗口没有用户的登录状态，只能访问公网地址，不能下载。

### 7.3 使用条款

| 家 | 官方原文要点 | ForeLens 的做法 |
|---|---|---|
| Anthropic | 法务页：在产品里运行 Claude Code，Claude Code 程序不得修改，不得去掉它自带的任何登录方式；每个终端用户用自己的 Anthropic API key、Claude 订阅凭据或云厂商凭据认证，费用直接记在用户自己名下（[法务页](https://code.claude.com/docs/en/legal-and-compliance)）。Agent SDK 概览另写：基于 SDK 做的产品，未经批准不得提供 claude.ai 登录或订阅额度 | 调用用户自己安装、自己登录的原版 `claude` 程序；登录由 `claude` 自己的登录命令完成，ForeLens 不经手凭据、不替用户付费；SDK 只在用户用 API key 时使用 |
| OpenAI | Sign in with ChatGPT：开源、本地运行的应用可以请求使用用户的 ChatGPT 套餐额度，付费或远程托管的应用需另行申请（[文档](https://developers.openai.com/siwc/token-sharing-open-source)） | 调用用户自己安装、自己登录的 `codex` 程序；登录由 `codex login` 完成，ForeLens 不经手凭据；Codex 本身是 Apache-2.0 |

### 7.4 skill

用 [Agent Skills](https://agentskills.io/) 格式。只给这部片用的存在项目的 `skills/<名字>/`，所有项目都能用的存在 ForeLens 目录的 `skills/<名字>/`（第 8.3 节）；哪个 Agent 装了就记在它的 `agents/<id>/agent.md` 里，启动它的会话时只开放这些：

| 家 | 怎么只给某个会话开放 |
|---|---|
| Claude Code | Agent SDK 的 `skills` 选项列出允许的名字，没列的模型看不到（[文档](https://code.claude.com/docs/en/agent-sdk/skills.md)）；`claude -p` 用 `--setting-sources project` 不加载用户自己装的 skill，再用 `--add-dir agents/<id>` 加载该目录 `.claude/skills/` 里给这个 Agent 的 skill |
| Codex | 从会话工作目录往上找 `.agents/skills/`，支持软链；`[[skills.config]]` 可以关掉指定的 skill（[文档](https://developers.openai.com/codex/skills)） |

两家的做法在 S16 里验证。用户在 Claude Code、Codex 里已经装好的 skill，由编导挑给某个 Agent 后才对它生效。

安全：公开的 skill 里有恶意的，Snyk 扫描 3984 个，13.4% 有严重问题（[报告](https://snyk.io/blog/toxicskills-malicious-ai-agent-skills-clawhub/)）。编导先读全部文件再装；skill 目录里的脚本要运行时，走第 7.1、7.2 节的审批，由用户同意；Agent 能写的数据仍按第 9.1 节检查。

### 7.5 对外暴露 ForeLens 的 MCP

MCP TypeScript SDK v2（`@modelcontextprotocol/server`）。Electron 主进程开 Streamable HTTP，只绑 127.0.0.1 并要求 token；另带一个很薄的 stdio 启动程序，给外部 Claude Code、Codex 作为 `command` 配置。内置的 `claude -p` 和 Codex 会话也连这个本机服务；走 Agent SDK 的会话用 `createSdkMcpServer` 进程内暴露。几条路共用同一套工具实现。

### 7.6 其他 Agent：Agent Client Protocol

- 名单：[官方名单](https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json)，Zed 和 JetBrains 用的是同一份。ForeLens 运行时读取，存一份在本机，没网时用存的那份（`src/main/acp-agents.ts`）。
- 安装：装到 ForeLens 自己的数据目录，不需要管理员权限。安装包按名单给的地址下载、核对校验值；npm 包用 ForeLens 下载的 Node.js 安装；Python 包用 uv 安装。本机已经有的命令直接用。
- 登录：`session/new` 答「需要登录」就是没登录。Agent 自己开浏览器的走 `authenticate`；要在终端里登录的，打开一个终端窗口运行它给的登录命令。能单独打开的 Agent 有「在终端里打开」按钮。
- 模型：Agent 在 `configOptions` 里给出的模型列在选中的 Agent 下面，选了以后用 `session/set_config_option` 设进会话。
- 工具：协议要求每个 Agent 都支持 stdio 的 MCP 服务，所以 ForeLens 用自己的程序起一个转发进程，把消息转给本机的工具服务。
- 权限：读写项目文件夹里的文件和 ForeLens 自己的工具直接放行，其余由用户在对话里的提问卡上决定。Agent 不来问就做的事，ForeLens 拦不住，例如 OpenCode 默认直接跑命令。

## 8. 项目数据结构

### 8.1 原则

- 唯一真相源是项目目录里的 JSON 文件，由 zod schema 定义并校验，每个实体有稳定 ID。
- 项目 JSON 只由 ForeLens 主进程写。Agent 一律通过 MCP 工具改，按 Agent 身份检查、锁定检查和撤销都在这里做。Agent 能直接写的只有 `actions/`（脚本）和 `pages/`（页面），主进程按 Task 留下改之前的版本。
- 时间统一用整数帧加项目帧率（参照 Kunpeng 的 24fps 整数帧、OTIO 的 `RationalTime`），不用浮点秒。
- 人物时间表和相机时间表分开，共用一条时间轴（参照 CodeV）。
- 一场戏（Scene）是预演和生成的单位；场与场按顺序连成一条线，延长就是接下一场，产品定义见 [../product/features.md](../product/features.md) 第 2 节。下一场的起始状态取自上一场的结束状态。
- Asset 是「引用 + 内容哈希」，大文件留在原位不进 Git（参照 OpenAssetIO 的 entity reference）。
- 人工锁定是数据的一部分，Agent 的写工具必须遵守（参照 Kunpeng `director_set_lock`）。

### 8.2 实体

| 实体 | 关键字段 |
|---|---|
| Project | id、片名、fps、分辨率、`worldId`、当前场 id |
| Agent | id、名字、头像（默认颜色、emoji 或图片）、种类（编导、摄制、演员、通用）、负责什么（用户可改写的说明文字）、绑定的实体 id（演员 Agent 才有）、由谁添加（用户或编导）、记忆文件路径、会话 id。新建项目时带的编导和摄制不能删除，演员和用户加的可以删；每个种类都可以有好几个，演员各绑定一个角色 |
| Script | 剧本文档：按场分段，每段关联 Scene id；编导写，用户批注 |
| World | 人物、场景、道具的基础定义；全片画风（文字说明和风格参考组 id） |
| Character | id、白模形状、身份参考图 id（一张拼图：无头的正、侧、背三视图，右侧放大头像，需要时加表情）、声音身份 |
| Prop | id、`states`（如 `folded`、`open`）、参考图 id（一张拼图：所有的面和各个状态） |
| Set | 场景地点（布景）：id、空间布局、固定物体、参考图 id，可被多场戏共用 |
| Action | 主体 id、帧范围、五个通用操作之一（播放动作、移动、挂接、伸手、改状态）、挂点（如右手拿信） |
| Camera | id、焦距、画幅、位姿关键帧 |
| Scene | 一场戏：id、顺序、地点（Set id）、时间、天气、光源（哪些灯开着、窗外和门外的光）、出场角色和道具、本场相机、起始状态（引用上一场的结束状态）、包含的 Shot、每次生成的 GenerationTask id 和当前用的是哪个 |
| Shot | id、所属 scene、帧范围、使用的 camera id、包含的 Action |
| EditVersion | 剪辑版本：id、所属 scene、上画机位轨（每段用哪台相机、在哪里切）、是否定稿；定稿由用户选，ForeLens 记下 |
| LightCue | 灯光轨上的一段：id、scene id、帧范围、用到的光源、主光方向、明暗、冷暖、照到的实体、描述 |
| AudioEvent | id、帧范围、类型（对白、音效、环境、音乐、沉默）、关联主体或动作、音量、空间位置、描述、提示词、参考音频。音乐挂在 Project 上，起止各用「场 id + 帧」，可以跨场；其余类型挂在 Scene 上 |
| StoryEvent | 剧情事件：id、帧范围、文字描述、关联实体；文字由编导写，帧范围跟着演员的动作对上 |
| Asset | id、类型、来源（原始、派生、生成）、文件引用、内容哈希、内容说明和归属（摄制 Agent 看内容写的，可以为空）、派生自哪个 asset 和提示词 |
| AssetRequirement | shot id、实体 id、出现的帧范围、用到的 asset id 和用法（直接用、当参考），这个实体还没有参考图的标「待生成」 |
| ReferenceGroup | 所属对象、适用镜头与帧范围、用途类型、asset 列表 |
| Annotation | 用户的批注：id、批在什么上（画面、图片、剧本或文档、时间轴的一段、页面）、位置、文字。位置按批在什么上各记各的：画面是 scene id、帧、看法（剪辑切换、某台相机、自由视角；批在成品上时是 GenerationTask id）、屏幕坐标，以及能求出时的实体 id；图片是 asset id 和图上坐标；剧本和文档是选中的文字和它在文档里的位置；时间轴是轨和那一段；页面是 Page id、点到的元素和它的文字。派给 Agent 的部分记在对应的 Task 里 |
| Page | Agent 做给用户看的一页：id、标题、哪个 Agent 做的、文件（`pages/<id>/index.html`） |
| Task | Agent 的一条任务：id、来源（消息、批注、派活）、由谁指定（用户或 Agent id）、交给哪个 Agent、内容、状态（排队中、等用户确认建议、进行中、编导核实中、已派出、已完成、没做成、已撤销）、进度（第几步、共几步）、结果说明和改动记录、核实结论和退回次数、annotation id（来源是批注时）、上级 task id（由编导转派时） |
| GenerationPlan | scene id（音乐是 project id）、中间表示、目标模型、编译后的请求、预计时长 |
| GenerationTask | plan id、模型、状态、费用、结果 asset id、生成时的输入指纹（本场预演的内容哈希、画风、用到的参考图、上一场的 scene id 和它用的 GenerationTask id） |
| Render | 类型（白模预览、正式生成）、scene id（音乐是 project id）、文件引用 |

### 8.3 目录

每部片一个文件夹，里面每个 Agent 一个：

```
ForeLens/                 新建项目时选的位置
├── skills/               所有项目都能用的 skill
└── 读信/                 一部片
    ├── project.json
    ├── skills/           只给这部片用的 skill
    ├── assets/
    ├── pages/            Agent 做给用户看的页面
    ├── memory.md         全剧组共同的记忆：用户的偏好、已确认的决定、编导定的标准
    ├── …                 其余按 requirements.md 第 5 节
    └── agents/
        └── <id>/
            ├── agent.md     负责什么和记忆
            └── chat.jsonl   和用户的对话
```

对话由 ForeLens 写进 `chat.jsonl`，界面上的对话从这里读。Claude Code、Codex 自己的会话记录在它们自己的目录里，ForeLens 只记会话 id；记录不在了（换了电脑、被清理）就开新会话，把 `agent.md` 和最近的对话给它，接着干。

沿用 [requirements.md](requirements.md) 第 5 节的建议目录，加一个 `forelens.lock`（锁定清单）和 `index/assets.json`（素材索引：路径、哈希、尺寸、时长）。用户传的文件算内容哈希，已有同样内容就指向已有的 asset；小于配置里的大小就复制进 `assets/originals/`，更大的只记原路径，原文件找不到时标成缺失。收文件、算哈希、写索引由 ForeLens 的代码做，完成后给编导一条 Task，由编导派给负责素材的摄制去看内容、写说明。文件名只是线索之一，不要求按格式命名。

### 8.4 导出

| 格式 | 内容 | 用途 |
|---|---|---|
| OTIO | 镜头、声音轨的剪辑时间，ForeLens ID 放进 metadata | 交给剪辑软件 |
| glTF/GLB | 几何、机位动画 | 交给其他三维工具 |
| USD（可选） | World | 交给 Blender、Unreal、Omniverse 流程 |
| MP4 | 整部片，和项目画面一样大：各场用的那一版视频按 Scene 顺序由窗口里的 mediabunny 接好，对白调到一样响；没生成的场用预演画面和时间轴上的声音 | 用户拿走整部片 |
| Fountain | 剧本 | 导入 |

## 9. Agent 剧组与场景接口

### 9.1 剧组名单

借动画片和影视剧组的分工。Agent 分四个种类：编导、摄制、演员、通用。新建项目时有一个编导和一个摄制；编导拆完剧本，通过 `add_agent` 工具给每个角色加一个演员；用户在头像栏手动添加任何种类的 Agent（每种几个都行）、改名、删除，并写明每个 Agent 负责什么。产品定义见 [../product/features.md](../product/features.md) 第 6 节。下表「只能写」一列是每个种类的默认权限。

分 Agent 的原则：一块活别人能干，就不单设一种 Agent。「只能写」按 Action 的主体分：主体是哪个实体，就由管这个实体的 Agent 写。演员绑定一个有名字的角色（动物、车辆这类会表演的东西也算）；其他种类不绑定实体，跨场存在。同一种类有好几个时，各自管哪些场、哪些东西按用户写的负责内容分，编导照着派活。地点、陈设、相机是项目里的实体，不是 Agent。

| 种类 | 负责 | 只能写 | 交出 |
|---|---|---|---|
| 编导（主 Agent） | 理解用户意图，定全部标准；剧本（和用户一起写，或把用户给的剧本整理进来）：故事、结构、人物、对白和旁白的词，每场戏的内容；拆场次（每场的人物、地点、道具和剧情要点），安排剧组（加演员、删除 Agent）和场次（加场、删场、调顺序）；按每个 Agent 写明的负责内容派活；给演员说戏、对镜头提要求；核实每条 Task 的结果，裁决冲突 | Agent 名单、标准文件、共同记忆 `memory.md`、Script、Scene 的增删和顺序及每场要点（文字，不带帧范围）、Scene 的文字部分、StoryEvent 的文字、每个人和东西归角色、群演、道具还是陈设 | 剧本、标准、每场戏的安排和裁决 |
| 演员 | 一个角色：各状态（平常、受伤、疲惫）的外观和参考图需求；读自己的角色设定和过往表现，把编导的指令变成走位、手部动作、表情和视线、对白时机和语气；嗓音 | 自己的 Character 定义和角色档案；主体是自己角色的 Action；角色发出的 AudioEvent（对白、画外音、呼吸、哭笑叫喊，提示词除外）；`models/` 里自己角色的模型 | 角色档案；本段动作轨；出现时交给模型的那一整张参考图；对自己那部分的说明 |
| 摄制 | 布景：按编导定的画风做每个地点的布景（一个地点一个 Set，几场共用）、道具和陈设的外观、状态变化和每一场在哪、在谁手里，灯光和场中的光线变化（同一场各台相机的光一致）、路人和群演；内置白模里没有的自己写代码做模型；运行 `validate`、截图自查。声音：旁白、音效（挂在对应的 Action 上）、环境音、整部片的背景音乐。镜头：每场放几台相机，定各自跟拍谁、景别、焦距和运镜，保证构图；镜头表；每段用哪台相机、在哪里切；一场可以剪几个版本，用户选一个定稿。素材和生成：管公共资产库，看用户传来的文件，写内容说明，合并重复的，素材替换后用引用关系找出受影响的场；写所有图片、视频、声音的提示词，用户确认后调用模型生成（其他 Agent 只能在试看额度内生成）；生成前用程序录白模视频和深度视频；收到编译检查的错误时改；生成结果和预演对不上时改写；真实视频放进「真实视频」轨道 | Set 的布局和几何、道具和陈设的 Prop 定义、主体是道具、陈设或群演的 Action（移动、改状态，挂在触发它的演员动作上）、Scene 的光源、LightCue、`models/` 里布景、道具和陈设的模型；旁白、音效、环境音、音乐、沉默的 AudioEvent；Camera 的位姿和镜头参数轨、Shot、EditVersion；Asset 的内容说明和归属、素材索引、ReferenceGroup 的归类、GenerationPlan 的 `text`、GenerationTask、AssetRequirement 的生图提示词、所有 AudioEvent 的提示词、生成的 Asset、导出的 Render | 布景、陈设、灯光和地点的场景图需求；旁白、音效和音乐轨；每个剪辑版本一条上画机位轨，每台相机拍到的实体（交给 Asset Analyzer）；素材和说明、受影响的场；提示词；生成的图片、视频、声音 |
| 通用 | 用户写明的其他工作 | 按用户写的负责内容 | 按用户写的负责内容 |

依据：FilmAgent 由导演、编剧、演员、摄影四类 Agent 协作，每个角色由一个演员 Agent 扮演，演员按角色设定对动作和对白提意见，导演汇总裁决，人工评测优于单 Agent（[arXiv 2501.12909](https://arxiv.org/html/2501.12909v1)）；作者列出的下一步要加美术指导、调色、灯光、音乐（[作者演讲稿](https://filmagent.github.io/static/SA24_FilmAgent.pdf)）；MovieAgent 由导演、编剧、剪辑、场景管理四类 Agent 分层规划（[arXiv 2503.07314](https://arxiv.org/abs/2503.07314)）；Agent 的名字、头像、可改写的角色模板照 breatic 项目页的 Agent 栏（`packages/shared/src/schemas/agent-profile.ts`，模板为通用、编剧、导演、美术、剪辑、演员；ForeLens 的种类为编导、摄制、演员、通用）；Cutscene Agent 由导演 Agent 统筹动画、摄影、声音子 Agent（[arXiv 2604.25318](https://arxiv.org/abs/2604.25318)）；Mind-of-Director 有独立的人物走位模块（[arXiv 2603.14790](https://arxiv.org/abs/2603.14790)）。专门写提示词的 Agent 见 MAViS 的 T2I、I2V Prompt Generator（[arXiv 2508.08487](https://arxiv.org/html/2508.08487v5)）和 Mora 的提示词选择与生成 Agent（[arXiv 2403.13248](https://arxiv.org/html/2403.13248v1)）；专门管场景的 Agent 见 MovieAgent 的场景管理、Continuity Studio 的 Location Agent 和 invideo 的 production designer（[说明](https://invideo.io/blog/multi-agent-ai-filmmaking/)）。在白模里打光见 Blockout 的灯光预设和 shotblock 的主光位；同一场的灯光归一个摄制统一管，几台相机切镜头才不跳光。道具按电影道具组的做法分随身道具和陈设：演员拿着、用着的归演员，布景里的归摄制（[StudioBinder](https://www.studiobinder.com/blog/what-is-set-dressing-definition/)、[Local 44](https://local44.org/node/14)）。相机作为场景里的独立单元、由摄制选出上画的那台；游戏引擎里由一个调度器按优先级选出上画的那台并处理切换或过渡，是游戏引擎的通行做法（Unity Cinemachine 的虚拟相机和 `CinemachineBrain`，[文档](https://docs.unity3d.com/Packages/com.unity.cinemachine@3.1/api/Unity.Cinemachine.CinemachineBrain.html)）。相机是场景里的一台相机，换一种拍法是另剪一版，相机在版本之间共用：Unreal Sequencer 的相机是场景里的对象，每个序列只有一条 Camera Cut 轨决定在哪里切（[文档](https://dev.epicgames.com/documentation/en-us/unreal-engine/cinematic-camera-cut-track-in-unreal-engine)），同一个镜头的不同拍法放在 Shot 的多个 Take 里（[Shot Track](https://docs.unrealengine.com/4.26/AnimatingObjects/Sequencer/HowTo/TracksShot)）；Premiere 把几个机位同步成一个多机位源序列，剪辑时在机位之间切，另剪一版就是另一个序列（[Adobe 帮助](https://helpx.adobe.com/lv/premiere-pro/using/create-multi-camera-source-sequence.html)）。「剪辑版本」由摄制管、用户选一个定稿，是我们的推断。上面这些项目把编剧和导演、写提示词、管场景、摄影、剪辑、声音分给不同的 Agent；ForeLens 按「一块活别人能干，就不单设一种 Agent」把编剧和导演并成编导，把其余并成摄制。

### 9.2 协作方式

- 所有 Agent 共享同一个世界状态和时间轴（项目 JSON），各自只能写自己名下的轨，由 MCP 工具按 Agent 身份检查，跟人工锁定走同一套检查。
- 编导定全部标准（画风、造型、灯光、镜头规矩等），写在编导名下的标准文件里；其他 Agent 只执行，开工时附上跟这件活有关的标准，编导核实时逐条对照。编导之下不设部门负责人。
- 用户可以直接给任何 Agent 派活。用户的每条消息和每件活记在项目的任务记录里，所有 Agent 都能读到；用户直接派给某个 Agent 的活，同时通知编导。接活的 Agent 有不同看法时先把建议发给用户，Task 状态是「等用户确认建议」，用户确认后才做。编导核实后觉得这件活本身不合适，也把建议发给用户，由用户决定。
- Agent 之间不互相聊天，靠 Task 和项目 JSON 知道彼此的进展。每次开始一条 Task 前，ForeLens 在给它的内容里附上「从你上次干活到现在，谁改了什么」：由程序从已完成的 Task 的改动记录里汇总，只列跟它的数据有关的（同一场、同一时间段、引用到的实体）。Task 做完，结果交回编导。一个 Agent 缺了别人管的东西，用 `request` 向编导提出，由编导派活，Agent 之间不互相派活。
- 给 Agent 的事统一成 Task，来源有三种：用户发的消息、用户的批注、编导派的活。每个 Agent 按先后一次做一条，改自己名下的数据，写结果，状态变成编导核实中；编导能看到所有 Task，可以改派或补充。用户 @编导 的，编导用 `assign_task` 转派给合适的 Agent。删除进行中的 Task 时先停掉这一轮。每条 Task 写数据时记下改了哪些字段和改之前的值，撤销时写回去，脚本换回改之前的版本；字段后来又被别的 Task 改过，就交给编导说明影响、等用户确认。批注的做法参照 Frame.io 的帧批注和 @：Agent 还能读到帧、画面位置、点到的实体。批注没写 @ 时交给编导，由编导派给负责的 Agent；点击处用 ID 缓冲（第 10 节）求出的实体随批注一起交给它，点到房间时是 ID 缓冲里的背景色。
- 编导核实：Agent 做完后，ForeLens 在编导的会话里开一轮，交给它任务原文、项目 JSON 改动前后的差异、批注那一帧（没有批注时取改动涉及的帧）改动前后的截图、`validate` 的结果。编导用 MCP 工具 `review_task` 给出通过，或者退回加原因；退回后 Task 排到那个 Agent 的最前面。退回次数的上限写在配置里，默认 2 次，超过就标成没做成。通过或没做成时，ForeLens 以编导的名义通知用户：应用内通知，窗口不在前台时用 Electron 的系统通知。没有改动项目数据的 Task 不核实。
- 用户在 Agent 忙时发的消息由 ForeLens 自己排队，这一轮结束后再发给 Agent，所以排队期间可以撤回和删除。「立即发送」插进正在跑的这一轮：Claude Agent SDK 往流式输入里推一条 `priority: "next"` 的用户消息，当前工具调用结束后在同一轮里读到（[官方文档](https://code.claude.com/docs/en/agent-sdk/streaming-vs-single-mode.md)），第 7.1 节的 `claude -p` 流式模式是否同样支持在 S7 里验证；Codex 用 `turn/steer`，带 `expectedTurnId`（Codex 0.144.4 导出的协议定义）。
- 编导派指令 → 演员、摄制并行产出自己名下的轨 → `validate` 查出画、两个实体抢同一个挂点、时间对不上 → 编导把错误发回管这份数据的 Agent 修。参照 FilmAgent 的 Critique-Correct-Verify 循环。
- 记忆分两层：全剧组共同的记忆 `memory.md`（用户的偏好、已确认的决定、编导定的标准），每个 Agent 自己的记忆 `agents/<id>/agent.md`（负责什么、设定、外观、声音、到目前为止的状态和已确认的表演或决定）。信息没有边界：任何 Agent 都能读所有人的记忆、对话、任务和项目数据；每次调用时自动读入共同记忆和自己的记忆；别人的记忆、对话和任务用 MCP 工具 `read_agent` 直接读，Agent 之间不需要互相发消息。各 Agent 只知道自己是谁、该遵守什么，写入仍然只写自己名下的数据，共同记忆由编导写。演到下一场时，实体从自己记下的结束状态接着演（第 12 节）。
- 实现：每个 Agent 是一个独立会话（Claude Code 一个会话，Codex 一个 thread），用户可以单独给它发消息、插话、停下。有任务时才启动会话，会话 id 记在项目里，下次接着用；同时运行的会话数有上限，上限写在配置里。只有编导能派活，用 MCP 工具 `assign_task`，写成一条 Task。每个 Agent 拿到的 MCP 工具只作用于它名下的数据。会话在前台接用户的话；搭场景、做模型、生成这类要花时间的活放到后台任务里做，几件可以同时进行，做完把报告交回这个 Agent，它检查后告诉用户。

### 9.3 工具与反馈

[../product/vision.md](../product/vision.md) 第 4.4 节要求「Coding 是原生能力」，现有项目有两种成熟做法：结构化工具加锁定加校验（Kunpeng），以及直接写代码再截图自查（mcp-for-blender、Intangible、CodeV）。ForeLens 两者都用：

| 层 | 内容 |
|---|---|
| 结构化工具（MCP） | `read_agent`（读任一 Agent 的记忆、对话和任务，所有 Agent 都能用）、`get_project_state`、`add_agent`、`assign_task`、`review_task`、`set_scenes`（加场、删场、调顺序，只有编导能用）、`undo_task`、`create_shot`、`set_object_transform`、`create_action`、`set_camera_motion`、`add_audio_event`、`set_lock`、`validate`、`preview_shot`（返回指定帧多机位截图）、`render_proxy_video`、`analyze_asset_requirements`、`compile_video_inputs` 等；每次写都过 schema 校验和锁定检查 |
| 代码层 | 复杂动作和运镜允许 Agent 写 TS 动作脚本（项目目录 `actions/*.ts`），脚本输出的仍是帧上的关键帧数据，执行后由主进程把结果写回 JSON；脚本在 Worker 里跑，没有文件和网络权限 |
| 反馈 | `preview_shot` 给截图，`validate` 给结构化错误（如人物出画、锁定冲突），Agent 据此自查后再交给编导 |
| 文件监听 | 主进程用 `@parcel/watcher` 监听 `actions/` 和 `pages/`：脚本改了就重新运行并刷新预览，正在看的页面改了就刷新 |
| 页面 | Agent 把页面写进 `pages/<id>/`，用 MCP 工具 `show_page` 登记，任务做完后用户在主屏看到。页面放在沙箱 iframe 里（不给 `allow-scripts`，页面里的脚本不运行），由自定义协议提供，CSP 只允许页面自带的样式和图片；批注由外层界面求出点到的元素 |

## 10. Asset Analyzer

输入：这一场当前的预演，即定稿剪辑版本的上画相机和各 Agent 的轨；用户点「生成这一场」时开始。输出：这一场的 AssetRequirement 列表和待生成清单。

1. 逐帧取这一场每个镜头的画面（用这个镜头的上画相机）。
2. 对每个采样帧渲染一张离屏 ID 缓冲：每个实体画成编码其 id 的纯色，房间画成背景色，读回像素就知道这一帧画面里有谁。遮挡自动算进去。
3. 合并成每个镜头的 `(实体, 出现的帧范围)`。出现的实体，把它那一整张参考图交给模型；没出现的不给，免得分散模型注意力。
4. 参考图是对象的整体参考，不按镜头拍到的角度、面、姿势或状态去挑，也不另做「某个角度」「某个姿势」的参考图：人物是站姿的无头正、侧、背三视图加右侧放大头像（需要时加几个表情），道具是所有的面和可变状态，都在同一张图上。模型自己知道这个对象在任何角度、姿势下是什么样。
5. 由 Agent 对照素材索引和图片内容判断已有素材能不能直接用；某个出现的实体还没有参考图，标「待生成」，由摄制 Agent 按造型说明写提示词生成那一张拼图；报张数和预估价格，用户确认后生成。

和各 Agent 的分工：ID 缓冲给出客观的「谁出现了」；演员和摄制为自己名下的东西补上几何看不出的说明（例如信件背面没有文字），写进提示词，并对照自己的记忆判断已有参考图够不够。

## 11. Prompt Compiler

### 11.1 中间表示

| 字段 | 内容 |
|---|---|
| `text` | 摄制 Agent 写的完整提示词：画风、镜头、动作、运镜、灯光、情绪；里面的参考写成占位符 `{{ref:<slotId>}}` |
| `slots[]` | 每个参考槽位：类型（identity、scene、lighting、prop_state、motion、camera、keyframe_first、keyframe_last、voice、sfx、music、previous_scene）、优先级、asset id、媒体种类、时长 |
| `proxyVideo` | 白模视频，标明「软参考」还是「严格控制」 |
| `audio` | 对白、音效、环境音的 AudioEvent 转成的声音描述和时间点，加上说话的角色的音色文件；配乐按第 12.3 节 |
| `timing` | 目标时长、帧率 |
| `continuity` | 是否延长上一场、上一场视频 |
| `notes[]` | 演员和摄制记下的说明（外观、服装、动作、表情、状态变化、地点、灯光、声音）和它对应的槽位，是摄制 Agent 写 `text` 的材料 |

分工：摄制 Agent 写文字，Prompt Compiler 是代码，负责检查和转换。摄制 Agent 读编导的标准和每场要点、镜头表、演员和摄制的 `notes[]`，写成 `text`；Prompt Compiler 检查占位符是否都有对应槽位、长度是否超过目标模型的上限，不合格就把错误返回给摄制 Agent 改。

### 11.2 每件事用哪个模型

产品里没有选模型的地方。能用的模型和各自管的事写死在 `src/shared/film-models.ts`，Agent 用别的会被拒绝；什么时候必须用白模见产品文档第 1.7 节。视频用 Seedance 2.5，它同时收白模视频、参考图和音色：

| 能力 | Seedance 2.5 |
|---|---|
| 参考图 | 30 张 |
| 参考视频 | 10 段，每段 4–30 秒 |
| 参考音频 | 10 段 |
| 首尾帧 | 有 |
| 延长 | `extend`，可向前向后，能同时带参考图 |
| 时长 | 4–30 秒 |
| 引用写法 | 按上传顺序写 `Image 1`、`Video 1`、`Audio 1` |

来源：[Seedance 2.5](https://docs.byteplus.com/docs/en/modelark/seedance-2-5.md)。调用走 gateway 的生成任务接口（`POST /v1/tasks`）或它的 MCP、命令行；各模型实际开放的参数和上限以 gateway 目录为准，例如 `seedance-2.5-text-to-video` 收 `images`（≤30）、`videos`（≤10）、`audios`（≤10）。Prompt Compiler 负责：按所选模型的上限和优先级裁剪槽位，把占位符改写成那个模型的引用写法。

### 11.3 提示词怎么写

各家的训练数据几乎都由模型重写成详细描述（DALL·E 3 是 95% 合成描述，Sora、Imagen 3、Veo 3、Seedance、Wan、混元视频同样用自家看图模型打标签），托管接口还会把用户的提示词改写成训练时的描述格式。提示词越接近这种格式，模型越照着做。摄制 Agent 按所选模型的写法写：

| 模型 | 结构 | 时间 | 引用参考素材 | 不要的东西 |
|---|---|---|---|---|
| Seedance 2.5 | 先绑定素材，再一句话概括（主体、地点、事件、类型和风格、运镜），再按段写细节，最后补充说明；一个镜头只写一种运镜 | `Shot N` 或整秒时间段（如 0–3 秒） | 按上传顺序写 `Image 1`、`Video 1`、`Audio 1`，每一个都在文字里写明是谁、取它什么；不能只靠图里的字 | 尽量正面描述；只对字幕和配乐写「no subtitles」「no BGM」 |
| Seedance 2.0 | 主体、动作、场景、光线色调、运镜、风格、画质、约束 | 只认 `Shot N`，不认秒数 | 同上；人物不用三视图 | 同上 |
| Kling 4.0 | `[Asset Roles]` 每个素材的角色、`[Overall Settings]`、`[Sequence of Events]` 按 0–X 秒、`[Audio]` | 按秒 | `@id`（如 `@image_1`）；写明哪些不要带过来 | 正面描述；字幕和背景音乐单独写「no」 |
| Wan 3.0 | 总体描述，再按 `Shot N [起–止 秒]` 写主体、场景、运动、画面控制，最后列负面词 | 每段 2–5 秒，不留空隙 | `Image N`、`Video N`、`Audio N`，三类分别计数 | 单独列，不重复正面已写的 |
| Veo、Gemini Omni | 主体、动作、风格，再写机位、构图、镜头、氛围；声音单独成句 | Omni 支持 `[0-5s]` | 不加标签，用文字描述参考图里的人 | Veo 列出不要的东西，不写「no」；Omni 可写「No dialogue」 |
| GPT Image 2.6 | 分段写场景、主体、细节、约束 | — | 按编号写每张图的用途（「image 1 的人放进 image 2 的场景」） | 写进约束段 |

各家共同的：

1. 描述顺序是主体和外观、按时间顺序的动作、场景、镜头（景别、角度、运动）、光线色调、风格。
2. 运镜用标准电影术语，一个镜头一种运动。
3. 对白写成「谁说 + 引号或括号里的原话」，一段提示词里对白只用一种语言。
4. 参考素材按类型和上传顺序编号，并在文字里逐个写明角色。
5. 单独的负面提示词字段正在被淘汰，只对字幕、配乐、水印、标志这类东西写简短的排除。

参考素材的数量：Seedance 官方建议主要人物 1–5 个，素材不要用满；2.5 在 5 个人物以内支持多视角人物图，超过 5 个改用单视角，2.0 不建议用三视图（[Seedance 2.5 提示词指南](https://docs.byteplus.com/docs/en/modelark/seedance-2-5-prompt-guide.md)、[Seedance 2.0 提示词指南](https://docs.byteplus.com/docs/en/modelark/seedance-2-0-prompt-guide.md)）。

来源：[DALL·E 3 论文](https://cdn.openai.com/papers/dall-e-3.pdf)、[Sora 技术报告](https://openai.com/index/video-generation-models-as-world-simulators/)、[Seedance 1.0 技术报告](https://arxiv.org/html/2506.09113)、[Wan 技术报告](https://arxiv.org/html/2503.20314)、[混元视频技术报告](https://arxiv.org/html/2412.03603)、[Imagen 3](https://arxiv.org/html/2408.07009)、[Veo 3 技术报告](https://storage.googleapis.com/deepmind-media/veo/Veo-3-Tech-Report.pdf)、[Kling 4.0 使用手册](https://kling.ai/document-api/api/usage-guide/kling-4-0.md)、[Wan 3.0 提示词指南](https://www.alibabacloud.com/help/en/model-studio/wan3-video-generation-prompt-guide)、[Gemini Omni](https://aistudio.google.com/docs/omni.md)、[GPT Image 提示词指南](https://developers.openai.com/cookbook/examples/multimodal/image-gen-1.5-prompting_guide)。

## 12. 一场接一场

延长就是接下一场戏，场与场按顺序连成一条线；每一场都是「上一场视频 + 本场素材」生成的。用户看到的流程见 [../product/features.md](../product/features.md) 第 2 节；下面是工程上怎么接。往前补前情用 Seedance 2.5 `extend` 的向前模式。正式出高清之前，可以先出 Seedance 2.5 Draft 样片（480p），确认后按样片出高清，成品沿用样片的提示词、素材和 seed。

### 12.1 每一场的输入

| 输入 | 来源 |
|---|---|
| 上一场视频 | 上一场确认的生成结果（Seedance 2.5 `extend` 的 `reference_video`，每段 4–30 秒） |
| 本场出场实体的完整身份参考 | [../product/features.md](../product/features.md) 第 2.4 节：每次都重新附带，不靠模型从上一场推断 |
| 本场需要的场景、道具、状态参考 | Asset Analyzer 对本场的结果 |
| 本场的白模视频 | 中间世界从上一场结束的那一帧接着演 |
| 本场提示词和声音 | Prompt Compiler |

### 12.2 衔接

- 中间世界是跨场连续的：上一场结束时每个实体的位置、姿态、道具状态、服装，就是下一场的开始。每个实体的结束状态由管它的 Agent 记下（角色由演员，道具、陈设和相机由摄制），下一场从这里接着演。
- 生成结果和中间世界可能对不上（模型把信放在了桌子另一边）。每场生成回来后，编导 Agent 看末尾几帧，对照中间世界的结束状态；不一致时先报给用户，由用户选「按生成结果改中间世界」或「重新生成这一场」，再接着往下演。
- 成品过时：拿 GenerationTask 的输入指纹跟现在比。本场预演、画风、参考图、上一场是谁有变化，直接标成过时。上一场换了一版时，编导比对新一版的末尾几帧和本场开头几帧，接不上才标。过时只提醒，用户确认才重新生成。
- 加场、删场、调顺序：改 Scene 的顺序，后面各场的起始状态按新的上一场重新求值；编导检查接得上，接不上的派给对应 Agent 改。
- 改剧情：用户或编导改了某一场的剧本，这一场和后面的场从新的状态接着演，旧版本留在历史记录里；只有用户确认生成的场才花视频生成费用。

### 12.3 音乐

对白、音效、环境音和只在一段视频里的配乐跟视频一起生成。要接过剪辑点的配乐另外生成一条，由 `place_real_video` 的 `sounds` 铺在接好的视频下面；改音乐只重新接一次，不用重新生成视频。成片里看得见、却没出声或声音不对的动作，用 `hunyuan-video-foley` 看着画面配，一次最多 15 秒，长的先用 `take_clip` 截一段；看不见的声音才用文字生成。`take_sound` 从视频或声音文件里取一段存成 WAV，用来做角色的音色文件，或者交给声部分离模型拆开；`clips` 里的每一段可以写 `from`、`to`（秒），只接这一段的画面和声音。`own_sound` 为 false 时，接好的视频只用 `sounds` 里给的声音。角色的音色文件放在公共资产库里，`generate` 用 `voiceProblem`（`src/shared/workspace/pictures.ts`）检查：提示词里有谁的台词，`audios` 里就要有谁的文件。

### 12.4 延长

Seedance 2.5 的官方接口 `omni_reference_task_type: extend` 可以向前或向后延长，同时附带参考图、视频、音频。gateway 的 `seedance-2.5-video-extend` 目前只收 `video` 和 `prompt`，不收参考图，满足不了「每次延长都附带完整身份参考」（第 16 节）。在这之前，用上一场的尾帧做本场首帧来接，人、衣服、光线接得上（spike S6）。

### 12.5 实时生成（远期）

产品定位见 [../product/vision.md](../product/vision.md) 第 2.2 节。生成速度快过播放速度时，一场接一场就变成实时生成，机制不变，多了调度：

| 环节 | 做法 |
|---|---|
| 世界运行 | 中间世界按时间轴持续推进，演员和摄制提前若干秒排好自己名下的动作，世界状态始终领先生成一个缓冲区 |
| 多机位 | 摄制放的每台相机持续给出自己的取景；主屏播放剪辑切换的画面，各相机的实时画面在左侧列出；主屏换成某台相机或自由视角时，剪辑切换的画面以小窗盖在主屏右上角继续播 |
| 上画调度 | 摄制 Agent 或用户实时选择上画相机；切换规则（硬切或过渡、最短停留时长）照 Cinemachine 的 Brain：按优先级选当前相机，相机之间按规则切换 |
| 生成调度 | 生成任务按段排队：上画相机的下一段优先；预算允许时为候选相机预生成；每段带上一段的结尾和完整身份参考，跟离线的一场接一场同一套输入 |
| 延迟 | 生成一段的耗时小于这段的播放时长，才能连续实时播放；不够快时自动退回离线延长（先预演、确认后生成） |

现状：gateway 上的视频模型生成一段需要分钟级时间（2026-12-10 实测 Seedance 2.5 生成 4 秒 480p，从排队到成功约 2 分 47 秒）。研究里已有实时、可控相机的生成模型，例如 MotionStream 单张 H100 29.5 帧/秒（[arXiv 2511.01266](https://arxiv.org/html/2511.01266v5)，许可证非商用）、Matrix-Game 3.0 720p 40 帧/秒（[arXiv 2604.08995](https://arxiv.org/abs/2604.08995)），数字都是作者自报。MVP 做离线的一场接一场；按场生成、世界状态跨场延续、相机和上画调度这几处数据结构从一开始就按实时的需要设计，模型够快时接上即可。

## 13. 模块与进程

```
Electron 主进程（Node）
  ├─ 项目存储：JSON 读写、zod 校验、锁定检查、文件监听
  ├─ Agent 运行器：原版 claude 程序（用 API key 时可用 Claude Agent SDK）/ codex app-server，审批回调，路径白名单
  ├─ MCP 服务：Streamable HTTP（127.0.0.1 + token）+ stdio 启动程序
  ├─ 外部工具：FFmpeg、Blender（可选，GPL 组件）、gateway 客户端（语言模型和生成任务）
  └─ 生成编排：任务队列、结果回收、费用记录
        ↓ IPC（白名单）
渲染进程（React）
  ├─ 首次设置和设置页
  ├─ 工作台：项目面板 + 新建项目的输入框
  ├─ Agent 头像栏（添加、改名、删除）
  ├─ 选中的 Agent（产出、对话与消息排队、任务列表）
  ├─ 全片（剧本文档 + 镜头思维导图）
  ├─ 主屏·预演（剪辑切换、跟随某台相机、自由视角）+ 右上角小窗 + 左侧各相机缩略图（Three.js，同一个渲染器画多个视口）
  ├─ 主屏·成品（`<video>`，跟视听时间轴同步）+ 右上角预演小窗 + 左侧各版本
  ├─ 批注层（钉在画面上的批注，@ Agent）
  ├─ 视听时间轴（Web Audio 时钟）
  ├─ 场次条 / 公共资产库 / 生成输入检查器
  └─ 离屏渲染：白模导出（WebCodecs + Mediabunny）、ID 缓冲分析
```

模块只通过项目 JSON 和主进程接口共享状态。Asset Analyzer 的离屏渲染和预览共用场景求值代码，保证分析的就是用户看到的那一版。

## 14. MVP 分阶段

| 阶段 | 内容 | 走通的循环 |
|---|---|---|
| 0 | 第 15 节的 spike | 验证关键假设 |
| 1 | Electron 壳、首次设置、界面多语言（5 种）和浅色、深色主题、工作台（项目面板和输入框）、项目创建与目录、Claude Code 接入（Codex 次之）、MCP 服务、文件监听、Agent 名单（编导和摄制默认存在，四个种类都可以添加、改名、删除）、给 Agent 发消息与排队、任务列表与撤销、剧本文档 | 用户输入想法，编导和用户写出剧本、按角色添加演员 |
| 2 | 场景 JSON 和求值、演员（每个角色一个）、摄制、预制白模（第 5.1 节）、人物与 5 个基础动作、道具状态、机位、白模打光（方向、明暗、冷暖）、主屏三种看法、右上角小窗与各相机缩略图、时间轴（灯光、对白、音效、音乐分轨）、批注派活、编导核实与通知、声音同步、全片的镜头思维导图、白模视频导出 | 编导派活，演员、摄制一起把读信那场戏做出来；用户在画面上批注，Agent 改完、编导核实后通知用户 |
| 3 | 锁定、局部修改 | 用户改意见，未改部分不动 |
| 4 | Asset Analyzer、素材索引、待生成识别、摄制的素材管理和生成、参考组、生成输入检查器 | 输出完整生成方案（第一个可交付价值） |
| 5 | 通过网关的 MCP 和命令行接入生成模型，模型写死在程序里（视频用 Seedance 2.5）、主屏的预演和成品切换与版本、生成结果与中间世界的核对、成品过时的标记、生成前的价格预估（按 gateway 公布的价格规则算，只是预估）和费用记录 | 正式生成一段并回收结果 |
| 6 | 一场接一场：Scene 的先后顺序、中间世界跨场延续、各 Agent 的记忆、按上一场视频加本场素材生成下一场、加场、删场、调顺序，整部片的音乐、连续预演（点「开始」，演完自动接下一场）、导出整部片的 MP4 | 一场一场往下演，可以从头连着看 |

两个主打方向分别在阶段 5（一次生成到位）和阶段 6（往下延长）兑现；验收用例的读信那场戏之后要至少连续接两场。阶段 2、3 的范围只做到阶段 4 用得上为止，不追求动作库和编辑功能完整。

## 15. 风险与 spike

| 编号 | 要验证的假设 | 方法 | 不成立时 |
|---|---|---|---|
| S1 | 同一份场景在实时 seek 到第 t 帧和导出第 t 帧时画面一致；4–6 个机位加 3 个蒙皮人物时 seek 流畅 | Electron 里跑 Three.js 原型，逐像素比较，量帧率。**已验证（2026-12-13）：成立。** 读信场景用预览渲染器（和界面同一套渲染设置，按导出尺寸 1920×1080、像素比 1）每次先随机跳 20 个帧位再落到目标帧，共 13 个帧位（覆盖 5 台相机），和按顺序导出的同一帧逐像素比，差异都是 0 像素，相机矩阵也相同。6 个机位加 3 个立柱人物，连续拖动 10 秒：屏幕刷新 120.5 Hz，画面帧率中位数 120.5、最低 5% 为 108.7，没有丢帧。本机：Apple M5 Pro（18 核，64 GB），macOS 26.6，Electron 45.7.0。人物是立柱加圆锥（5.1 节），不是蒙皮人物 | 预览降级（隐藏非焦点机位） |
| S2 | 立柱人物能表达坐下、拿起物体挂到手上、拆信、在 3.5 秒转身 15°、走位，Agent 靠工具一次写对的比例够高 | 五个通用操作（播放动作、移动、挂接、伸手、改状态），动作只记意图、在时间轴上显示。**已验证（2026-12-13）：前半成立。** 五个动作都能用这五个操作写出来，读信和化妆品两个样例都搭得出；单元测试（含 Three.js 场景图测试）查过信挂在手部挂点上、坐点对齐、信按状态折着或打开、在 3.5 秒处转身 15°。Agent 一次写对的比例要等 Agent 接入后再测 | 增加挂点和状态 |
| S3 | 对白、音效、音乐三轨在 seek 后重新调度，误差小于 1 帧；导出的音视频在 `ffprobe` 里对齐 | 原型 + `OfflineAudioContext` + WebCodecs。**已验证（2026-12-13）：成立。** 在应用里点时间轴跳到 11 个帧位再点播放：开头的脉冲和已在播放的片段里的标记脉冲，排程误差都是 0 毫秒；另从其中 8 个帧位起播，片段开头那一帧最早能上屏的时刻比它的声音晚 14.1–22.0 毫秒（不含屏幕自身的显示延迟），不到 1 帧（41.7 毫秒），这台屏幕一次刷新 8.3 毫秒。导出文件里 13 个脉冲的误差都是 0 毫秒，ffprobe 查到视频 10.000 秒、AAC 音频 10.025 秒，两条流都从 0 开始。系统报告的输出延迟只作参考、未经物理验证：MacBook Pro 扬声器 0.027 秒；画面时钟每一帧按这个值补偿，蓝牙耳机的准确度取决于系统报告的值。本机：Apple M5 Pro（18 核，64 GB），macOS 26.6，Electron 45.7.0 | 导出改走 FFmpeg 混音 |
| S4 | 1080p、24fps、10 秒、每个机位一条，三平台导出速度可接受 | WebCodecs + Mediabunny（确认 MPL-2.0 文件级 copyleft 可接受）。**已验证（2026-12-13）：成立。** 每条 240 帧。本机（Apple M5 Pro）白模视频 1.3 秒，6 个机位各 1.1 秒左右。CI 的虚拟机上：macOS（Apple M1 虚拟机，3 核）白模视频 9.4 秒，各机位 2.7–3.2 秒；Linux（Xeon 4 核）和 Windows（EPYC 4 核）没有显卡，用的是软件渲染 SwiftShader，各条 24–45 秒 | 主进程管道给 FFmpeg |
| S5 | ID 缓冲能正确判出每个镜头里出现了哪些人物和道具 | 读信场景，对比人工标注。**已验证（2026-12-13）：成立。** 120 张帧、960 项「这个实体在不在画面里」，和人工标注全部一致；按镜头汇总，5 个镜头各自出现了谁也和人工标注一致 | 加射线采样复核 |
| S6 | 闭源视频模型把白模视频当软参考时能跟住运镜 | **已验证（2026-12-11）：成立。** 同一段 8 秒、三个镜头的白模视频，Seedance 2.5 和可灵 4.0 Flash 各生成一次：切镜头的时间和白模差不超过 1 帧，房间布局、走位、机位和运镜都跟住了；只给文字的对照组，这些全由模型自己定。白模的错也会照抄：人偶的手没抓住信，两个模型都生成了信悬空、两手张开的画面。人偶的走路也照抄，走得僵。人偶换成一根没有四肢的立柱（位置和朝向不变），提示词写明立柱就是她、动作由她自己来：两个模型的站位和镜头都跟住，走路、坐下、拿信都自然。隐藏人偶只留布景和运镜，动作也自然，走位慢约半秒。[Pixo 的教程](https://pixo.video/blog/seedance-previz-blockout)转述 Seedance 官方指南，也说替身不要带四肢，否则动作会僵。用上一段的尾帧做首帧接着生成，人、衣服、光线接得上，尾帧里的错也会带过去 第二轮把素材给足再测（角色图 4 张、场景图 1 张、10 秒 5 个镜头的立柱白模，文字一句不提镜头）：Seedance 2.5 的切镜头时间差不超过 1 帧，机位、摆设和人的位移都和白模对上，台灯在画面里的位置只差画面宽度的 1%–3%。同样的素材不给白模、改用文字把 5 个镜头的时间、机位、焦段和运动写到最细，跑两次：镜头顺序和拍什么大致对，切点最多差 0.75 秒，台灯位置差 7%–27%，两次之间也差很多，一次把场景图原样当成第 1 个镜头，一次把第 5 个镜头拍到了窗外。结论：文字能说清拍什么，控不住机位和运动；要确定就得给白模。去掉场景图，摆放照样对，只是样子变了；去掉角色图，换了个人。例外是从背后拍的镜头：给了角色图，三次都拍成了正脸，文字补一句「从背后看她」就跟住了。可灵 4.0 Flash 只跟住一部分：它把场景图的俯视角度当成了一个镜头。场景图不能用剖开、周围留空的俯视图：房间外面那圈空白会被拍进成品，文字写明房间是封闭的、把空白涂成白色都治不住；换成从房间里面高处斜往下拍的两张（两个相反的方向，画面被墙、地面和天花板填满），5 段都没再露出空白。白模也要有天花板，否则成品的墙顶是断的。体型大小能跟着白模变大，缩不到模型觉得太小的尺寸：用方块代表怪物，文字不写几米，12 米的方块出来十几米，6 米的出来约 6 米，3 米的出来也有 4–6 米；加文字写明 3 米、把方块换成粗略体型、加角色站成一排的身高对比图，都没降到 3 米。位置和机位照样跟住 | 不需要 |
| S7 | 原版 `claude -p` 流式模式（会员登录）和 Claude Agent SDK（API key 或经 gateway `/v1/messages`）都能跑通工具调用、审批、流式输出，多个会话并行时能分别插话和停下；路径白名单在 macOS、Linux、原生 Windows 都关得住 | 原型 | 不一致的请求格式交 gateway 补齐；Windows 默认只读 |
| S8 | gateway 补上 Responses 接口后，`codex app-server` 的审批往返、`turn/steer`、`turn/interrupt`、`workspaceWrite` 全流程可用 | 原型 | Codex 推迟到阶段 1 之后 |
| S9 | 取消 Agent 时它启动的 Blender、FFmpeg 子进程树被一起清掉 | 原型 | 主进程按进程组自管 |
| S10 | 在 TB 级素材目录旁监听项目里的脚本目录，不占满 CPU 或 inotify | `@parcel/watcher` 实测 | 只监听项目目录，素材按需建索引 |
| S11 | 按四个种类分工后，动作冲突能靠 `validate` 加编导裁决在 2–3 轮内收敛；比单个编导 Agent 包办时动作和提示词更准 | 读信场景加一个双人对话场景，同一指令分别用「单 Agent」和「四个种类的剧组」各跑一遍，比对结果和调用次数 | 演员的活并进摄制，只保留编导和摄制 |
| S12 | Blockout 的代码质量和数据结构能撑起剧组 Agent、Asset Analyzer 和一场接一场 | 通读代码，按阶段 1、2 的内容逐项对照 | 已完成：不当底座，主程序从头写，搬用布景、道具、运镜和镜头光学（第 4.1 节） |
| S13 | 3D 白模视频加 2D 画风参考图，视频模型能生成 2D 动画画面，走位和运镜跟住白模，画面不带白模的立体质感 | 读信场景的同一段白模视频，配 2D 画风参考图和提示词调 Seedance 2.5，最低档参数 | 由摄制先把关键帧生成成 2D 画面，当首尾帧参考 |
| S14 | 提示词写明不要音乐后，视频模型生成的视频里只有对白、音效和环境音 | 读信场景调 Seedance 2.5，最低档参数，用声部分离模型查有没有配乐。已测 4 段，都没有配乐 | 关掉模型的声音输出，对白、音效单独生成后混入 |
| S15 | 提示词加打光参考图能让视频模型按灯光轨打光，同一场切镜头不跳光；白模视频里带上打光时效果更好 | 读信场景的同一段，分别用「平光白模」和「打光白模」加同一份提示词、打光参考图调 Seedance 2.5，最低档参数 | 白模一律平光，打光只靠参考图和提示词 |
| S16 | 两家都能让每个 Agent 的会话只看到装给它的 skill，skill 里的脚本运行前一定经过审批 | 装两个测试 skill 分给两个会话，各问一遍能用哪些 skill；skill 里放一个写文件的脚本 | 把 skill 正文写进该 Agent 的 `agent.md`，脚本一律不运行 |

## 16. 需要决定和确认的事

| 事项 | 现状 | 谁定 |
|---|---|---|
| ForeLens 的开源许可证 | 已定：Apache-2.0。Blender 相关脚本必须 GPL，单独成组件 | 已定 |
| 模型接入 | 已定：Coding Agent 用用户自己的，账号或 key 在 Agent 里设置；图像、视频、声音生成走 gateway | 已定 |
| gateway 支持 Seedance 2.5 Draft 样片 | 先出 480p 样片、确认后按样片出高清；gateway 目录目前没有 `draft` 参数 | gateway 维护方 |
| gateway 的 Seedance 2.5 延长收参考图 | `seedance-2.5-video-extend` 目前只收视频和提示词；ForeLens 每次延长都要附带完整身份参考 | gateway 维护方 |
| 第 4 节没读的论文 | 已读完：Video-Coder（arXiv 2611.09894）、VibeVideoAgent（2611.34237）、Coda-DaVinci（2611.26595），结论在第 4 节 | 已完成 |
