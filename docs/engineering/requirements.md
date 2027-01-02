# ForeLens 工程要求

这份文档是立项说明里写给工程 Agent 的部分。其中的架构划分、技术倾向、接口命名和数据结构是初步设想，不是已定决策；调研结论、当前方案和之后已定的事项（许可证、模型接入）见 [architecture-research.md](architecture-research.md)。产品定位与功能见 [../product/vision.md](../product/vision.md)、[../product/features.md](../product/features.md)。

## 1. 实施要求

收到项目说明后，不要立即盲目开始实现全部功能。首先完成：

1. 调研现有开源项目及可复用组件。
2. 核实相关项目的许可证和实际功能。
3. 比较 Blender、Three.js、Godot 等三维执行方案。
4. 比较 Electron、Tauri 等桌面客户端方案。
5. 调研 Claude Code、Codex 的本地集成方式。
6. 设计统一的影视场景及时间轴数据结构。
7. 设计 Agent 与场景执行环境之间的接口。
8. 设计 Asset Analyzer 的工作机制。
9. 设计 Prompt Compiler 的模型适配机制。
10. 提出最小可行架构及分阶段实施计划。
11. 建立端到端 MVP 验收用例。
12. 明确技术风险和需要验证的假设。

另外：

- 优先复用成熟开源能力，不重复开发底层引擎。
- 优先实现完整的创作闭环，而不是孤立地追求某个模块的复杂程度。
- 从一开始就支持模块化、可扩展和外部 Agent 集成。
- 对 Agent 生成的代码及本地工具调用，设计合理的工作目录隔离、权限管理和用户授权机制，避免无边界地访问或修改用户本地资产。

尚未确定、待调研后定的事项：项目最终名称、开源许可证、最终三维引擎、Agent 接入协议、模型适配方式。

## 2. 建议的模块划分

| 模块 | 负责 |
|---|---|
| Desktop Application | 桌面窗口、用户界面、本地文件系统访问、本地项目管理、Agent 进程管理、MCP 连接管理、外部程序调用、权限控制。候选：Electron + React + TypeScript、Tauri + React + TypeScript 或其他经过验证的桌面技术；说明里倾向 Electron（Node.js 生态适合本地进程管理、MCP 集成及 Coding Agent 接入），最终由调研定 |
| Local Agent Runtime | 接入 Claude Code、Codex、其他 Coding Agent、MCP Servers、Skills、CLI 工具、本地脚本；支持启动及管理 Agent、获取执行结果、流式输出、任务取消、用户确认、工作目录隔离、项目上下文注入、文件变化监听、Agent 生成内容的重新加载。第一版不要求自研完整 Agent 框架，尽可能复用成熟 Coding Agent |
| World State Engine | 维护统一的影视世界状态：人物、场景、道具、空间关系、资产身份、剧情事件、对象状态、时间状态、镜头状态。同一个世界可以拥有多个摄像机 |
| Scene and Motion Engine | 基础三维场景、模型导入、人物骨骼、动作动画、人物走位、道具动画、关键帧、时间定位、场景执行。不要求重新开发完整的三维建模软件 |
| Camera Engine | 摄像机位置、朝向、焦距、视野、景别、摄像机运动、运镜速度、多机位、镜头切换 |
| Audiovisual Timeline Engine | 统一时间基准，同步三维场景、人物动作、摄像机、剧情事件、对白、音效、音乐、参考素材、已生成视频；支持精确时间定位和确定性播放 |
| Asset Analyzer | 镜头可见对象分析、参考素材需求分析、物体观察角度分析、道具状态分析、已有资产匹配、缺失资产识别、资产分组、资产生成任务规划。核心自主研发模块之一 |
| Prompt Compiler | 把导演意图、场景状态、镜头设计及资产需求转换为生成模型输入：生图、视频、音效、音乐提示词，对白生成参数，参考素材组合，时间约束，模型调用参数。每件事用哪个模型写死在程序里（视频用 Seedance 2.5），中间表示按那个模型的格式转换 |
| Generation Orchestrator | 调用图像、视频、音频生成模型；视频延长；局部生成；异步任务管理；生成结果回收；生成记录；成本记录；资产归档 |
| Version Manager | 场景版本、用户确认状态、修改历史、局部更新、回退、资产版本、生成结果关联 |

## 3. 三维引擎选型原则

项目需要三维能力，但不从零开发完整的三维引擎。重点调研：

| 候选 | 说明里列的优势 | 可作为 |
|---|---|---|
| Blender | 成熟的三维建模能力、完整的骨骼和动画系统、Python API、CLI、丰富的资产生态、可程序化渲染、Coding Agent 已具备一定操作能力 | 复杂场景构建、三维资产处理、骨骼及动作处理、白模视频渲染 |
| Three.js | JavaScript/TypeScript 生态、实时渲染、易于嵌入桌面应用、多机位显示、Agent 可以直接编写场景代码、MIT 协议 | 实时视听演示引擎、轻量级三维场景引擎、多机位监视器、程序化镜头执行环境 |
| Godot | 成熟的实时三维引擎、动画系统、骨骼系统、物理系统、音频系统、MIT 协议 | 集成度更高的原生视听执行环境 |

选型重点考虑：Coding Agent 操作效率、实时反馈速度、多机位同步能力、人物动作实现难度、音频同步能力、本地资产导入能力、白模视频导出能力、场景数据可分析性、开源协议兼容性、跨平台能力、后续维护成本。不因为某个引擎功能最强就直接选择它；项目需要的是可编程的影视表达环境，而不是专业三维建模软件的全部功能。

## 4. MCP 与外部工具集成

两个方向都要支持：MCP Client 已实现，MCP Server 还没有实现。

**MCP Client：** 让 Agent 调用用户本地或远程的 MCP Server，例如 Blender MCP、素材库、资产搜索、本地文件工具、动作生成工具及其他自定义工具。界面上叫「外部工具」：在「设置」里添加的给所有项目用，在「项目信息」里添加的只给那个项目用；ForeLens 自己去连，再跟自带的工具一起交给 Agent，所以换 Agent 程序不用重新配置。每次使用前问用户，用户点「以后都允许」之后不再问；后台任务里没人可问，只能用已经一直允许的。影片的画面、镜头和声音只由 ForeLens 生成：外部工具产出的文件放在项目的 `outside/` 里，不能直接放进「真实视频」轨道。

**操作其他软件：** 没有 MCP 的软件，由 ForeLens 带的驱动 [cua-driver](https://github.com/trycua/cua)（MIT，`pnpm driver` 按固定版本和校验值下载到 `vendor/`，打包时放进应用）操作。驱动由主进程启动，macOS 权限算在 ForeLens 上，关掉了它的使用统计；`src/main/computer-use.ts` 在每个动作之前核对软件、进程和窗口。目前只有 Mac 有，Windows 和 Linux 上 Agent 没有这组工具。

**MCP Server：** 把 ForeLens 的核心能力暴露给外部 Claude Code、Codex 等 Agent。建议的工具接口（具体命名及参数由工程设计）：

`create_project`、`get_project_state`、`create_scene`、`add_character`、`add_prop`、`set_object_transform`、`set_character_pose`、`create_action`、`create_camera`、`set_camera_motion`、`create_shot`、`add_audio_event`、`update_timeline`、`preview_shot`、`render_proxy_video`、`analyze_asset_requirements`、`compile_image_prompts`、`compile_video_inputs`、`compile_audio_inputs`、`generate_asset`、`generate_video`、`extend_video`、`export_timeline`

## 5. 项目数据结构

项目应具备独立于具体渲染引擎和生成模型的结构化描述。建议的核心实体：

| 实体 | 含义 |
|---|---|
| Project | 影视项目 |
| World | 统一影视世界 |
| Scene | 场景 |
| Character | 人物 |
| Prop | 道具 |
| Asset | 基础或派生资产 |
| Action | 人物或物体动作 |
| Camera | 摄像机 |
| Shot | 镜头 |
| Timeline | 统一时间轴 |
| AudioEvent | 声音事件 |
| StoryEvent | 剧情事件 |
| AssetRequirement | 参考资产需求 |
| ReferenceGroup | 分组参考素材 |
| GenerationPlan | 生成方案 |
| GenerationTask | 模型生成任务 |
| Render | 演示或正式生成结果 |

核心数据设计支持：稳定 ID、时间范围、对象关联、资产来源、生成提示词、版本关系、用户确认状态、可追溯性。

场景代码可以是项目的重要组成部分，但不应让整个项目的状态只能通过阅读任意程序代码才能理解。应设计明确的数据接口，使 Agent、渲染引擎、资产分析器和 Prompt Compiler 共享必要状态。

建议的项目目录（概念性，不是最终规范）：

```
film-project/
├── project.json
├── AGENTS.md
├── world/
├── characters/
├── scenes/
├── props/
├── assets/
│   ├── originals/
│   ├── references/
│   ├── generated/
│   └── audio/
├── actions/
├── cameras/
├── shots/
├── timelines/
├── prompts/
├── generation-plans/
├── renders/
│   ├── previews/
│   └── final/
└── history/
```

大型影视资产不默认纳入普通 Git 仓库，可以通过本地文件引用、内容哈希及资产索引管理。

## 6. 开源项目调研方向

正式选型前重新核实仓库现状、许可证、源码质量及实际能力：

- ShotBlock：https://github.com/shanghaicellcenter/shotblock
- Framewright：https://github.com/raydeStar/framewright
- Kunpeng Director：https://github.com/pengfeiqiao/kunpeng-director
- Continuity Studio：https://github.com/momorzq-oss/Continuity-Studio
- Blender：https://github.com/blender/blender
- Three.js：https://github.com/mrdoob/three.js
- Godot：https://github.com/godotengine/godot
- 论文 CodeV: Taming Video Generation via Agentic Coding。它的程序化白模生成思路有参考价值，但 ForeLens 不局限于白模驱动视频生成，还要解决多种视听表达探索、参考资产需求分析及生成输入编译。

重点研究：Agent 操作三维场景的方式、场景与动作的数据表达、多机位实现、时间轴设计、人物骨骼控制、参考资产组织、提示词编译、MCP 接口、本地 Agent 运行环境。核实结果见 [architecture-research.md](architecture-research.md) 第 4 节。
