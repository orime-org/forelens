# ForeLens

[English](README.md) · [简体中文](README.zh-CN.md) · 繁體中文 · [日本語](README.ja.md) · [한국어](README.ko.md)

**先看見，再生成。**

ForeLens 是一款開源的 AI 影視創作桌面應用程式。你帶來一個想法或一份劇本，一組 AI Agent 把它寫成劇本，用簡單的 3D 搭出每一場戲，再用虛擬攝影機拍給你看。你邊看邊提修改意見，滿意之後，每場戲照著你看到的樣子生成真實影片。

**[下載](#下載)** · [從想法到成片](#從想法到成片) · [從原始碼執行](#從原始碼執行)

![同樣的鏡頭放在一起：左邊是 3D 預演，右邊是成片](docs/images/preview-and-film.webp)

*同樣的鏡頭，左邊是 3D 預演，右邊是成片。出自一部用 ForeLens 做的短片。*

## 為什麼先搭 3D

只用文字描述，人站在哪、鏡頭怎麼動、每個動作多長，都由影片模型自己決定，而且每次生成都重新決定一遍。ForeLens 先在一個簡單的 3D 場景裡把這些定下來，這個場景叫「白模」。移動演員、換機位、改台詞都在白模裡做，改完馬上能看。定好以後，再把白模錄成影片，連同角色、場景、道具的圖片一起交給影片模型照著拍。

## 下載

到 **[發布頁](https://github.com/orime-org/forelens/releases/latest)** 下載最新版。

| 你的電腦 | 檔案 |
|---|---|
| Apple 晶片（M1 及以後）的 Mac，macOS 13 或更新版本 | `mac-arm64.dmg` |
| Intel 晶片的 Mac，macOS 13 或更新版本 | `mac-x64.dmg` |
| Windows，64 位元 | `.exe` |
| Ubuntu 或 Debian，64 位元 | `.deb` |
| 其他 Linux，64 位元 | `.AppImage` |

不知道自己的 Mac 是哪種晶片，點左上角蘋果選單裡的**關於這台 Mac**，上面寫著 Apple 晶片還是 Intel 處理器。

安裝檔還沒有付費的簽署憑證，所以第一次開啟時系統會先攔一下。在 Mac 上這樣開啟：

1. 打開 `.dmg`，把 **ForeLens** 拖進**應用程式**。
2. 打開 ForeLens。系統會說無法驗證它是否為惡意軟體，點**完成**，不要點**丟到垃圾桶**。
3. 打開**系統設定 → 隱私權與安全性**，往下捲到**安全性**，點**強制打開**。這個按鈕在第 2 步之後大約一小時內有。
4. 再點**打開**，輸入登入密碼。以後就能直接打開了。

Windows 上，點**其他資訊**，再點**仍要執行**。

第一次開啟時，點**先看範例**可以看一部有三場戲的短片，不需要任何帳號。做自己的片子需要：

| 項目 | 說明 |
|---|---|
| AI Agent | 劇組靠它工作，用你自己的：[Claude Code](https://code.claude.com/docs)、[Codex](https://developers.openai.com/codex)、[OpenCode](https://opencode.ai)，或 [Agent Client Protocol](https://agentclientprotocol.com) 名單裡的其他 Agent。本機已經裝了的，ForeLens 能認出來；沒裝的，點一下就能安裝和登入 |
| Orime Token API key | 生成圖片、聲音和影片要用，做 3D 預演不需要 |

> **早期版本。** 從想法到成片的流程已經走通，功能仍在頻繁變動。還缺什麼請看[還沒做的](#還沒做的)。

## 從想法到成片

![ForeLens 工作區：左邊是劇組，中間是 3D 場景，下面是時間軸](docs/images/workspace-zh-TW.png)

| 步驟 | 做什麼 | 你要做的 |
|---|---|---|
| 1. 寫 | 編導把你的想法、劇本、圖片或其他檔案寫成劇本、視聽方案和分鏡 | 看一遍，在任何一句話上批註，認可 |
| 2. 定樣子 | 每個角色、場景、重要道具和聲音各有一份基準圖或錄音，所有場次都用它 | 看一看，說哪裡要改 |
| 3. 搭白模 | 每場戲在 3D 裡搭好，有演員、燈光、運鏡和剪輯 | 播放來看，可以換機位、自由移動視角，提修改意見 |
| 4. 拍樣片 | 每場戲照著白模生成 480p 樣片，互不等待的場次同時做 | 看樣片，在畫面上批註 |
| 5. 合成整片 | 各場接起來，加上配樂、環境音和字幕 | 認可整片 |
| 6. 收尾 | 轉成高畫質，或者到剪輯軟體裡接著剪 | 想做的時候說一聲 |

## 有什麼不一樣

- **劇組各有分工。** 編導管故事，視聽管人以外看得見、聽得見的一切，攝製負責拍，每個角色有一個演員檢查自己的戲。其他工作可以自己加 Agent。
- **自己做的不能自己說了算。** 每個環節都由一個沒參與的 Agent 來挑錯。圖片、樣片和整片由三個 Agent 分頭看，第四個核實他們挑出的問題。
- **人和場景前後一致。** 基準圖一換，用到它的東西會全部列出來，重做，再檢查。
- **錯誤在 3D 裡就能發現。** 走得太快、人站進桌子裡，在生成影片之前就會標在時間軸上。
- **哪裡不對點哪裡。** 點畫面、劇本裡的一句話或時間軸上的一塊，寫下要改什麼。
- **用程式碼畫鏡頭。** 片名、圖表、螢幕畫面和抽象特效不需要影片模型，用這場戲自己的機位一格一格畫出來。
- **接著去剪輯軟體裡剪。** 可以匯出帶一種或兩種語言字幕的 MP4，也可以匯出剪映、CapCut、Premiere Pro、DaVinci Resolve、Final Cut Pro 或 OpenTimelineIO 的專案，鏡頭、對白、音效、音樂各在自己的軌道上。
- **接上你自己的工具。** MCP 服務新增一次，整個劇組都能用。在 Mac 上，Agent 還能操作其他軟體，每個軟體都要你先同意。

介面支援 English、简体中文、繁體中文、日本語、한국어。你用什麼語言說話，劇組就用什麼語言回答。

## 檔案都在你自己的電腦上

每個專案就是電腦上的一個普通資料夾，場景、3D 模型、聲音、對話和生成的影片都在裡面。Orime Token API key 加密保存在本機。

會離開電腦的有兩樣。Agent 讀到的內容，透過你給它的帳號或 key 傳給它背後的模型；自己沒有搜尋的 Agent 查網頁時用 Bing 或 Google。要生成的內容，傳給 Orime Token。

劇組只在專案資料夾裡工作，要用你的其他檔案會先問你。系統能把 Agent 執行的命令限制到什麼程度，要看用的是哪個 Agent：

| 系統 | Claude Code | Codex |
|---|---|---|
| macOS | 只能碰專案資料夾 | 只能碰專案資料夾 |
| Windows | 系統沒有限制，依你自己的 Claude Code 設定放行 | 第一次用時由管理員同意一次，之後只能碰專案資料夾；沒有同意的話，只能改專案裡的檔案，但讀得到其他檔案 |
| Linux | 只能碰專案資料夾，需要先裝 `bubblewrap` 和 `socat` | 只能碰專案資料夾 |

用其他 Agent 時，每條命令 ForeLens 都會先問你。

## 還沒做的

- 帶簽署的安裝檔
- Windows 和 Linux 上，3D 預演裡的台詞臨時配音。Mac 上由電腦內建的語音來唸
- Windows 和 Linux 上，Agent 操作其他軟體

## 從原始碼執行

需要 Node.js 24 或更新版本。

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
| `pnpm dev` | 執行應用程式，改程式碼後自動重新整理 |
| `pnpm typecheck` | 型別檢查 |
| `pnpm test` | 單元測試 |
| `pnpm e2e` | 在真實應用程式裡跑端到端測試 |
| `pnpm package` | 打包出目前系統能用的應用程式，放在 `release/` |
| `pnpm package --installers` | 打包出目前系統的安裝檔，放在 `release/` |

ForeLens 用 TypeScript 編寫，基於 Electron、React 和 Three.js。改程式碼的規則見 [AGENTS.md](AGENTS.md)，產品和架構文件（簡體中文）見 [docs/](docs/README.md)。歡迎到 [Issues](https://github.com/orime-org/forelens/issues) 回報問題、提想法。

## 授權條款

[Apache License 2.0](LICENSE)。第三方軟體列在 [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES)。
