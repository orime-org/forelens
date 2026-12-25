# ForeLens

[English](README.md) · [简体中文](README.zh-CN.md) · 繁體中文 · [日本語](README.ja.md) · [한국어](README.ko.md)

**先看見，再生成。**

ForeLens 是一款開源的 AI 影視創作桌面應用程式。你帶來一個想法或一份劇本，一組 AI Agent 會把它拆成一場場戲，用簡單的 3D「白模」搭出來，再用虛擬攝影機拍給你看。你邊看邊提修改意見，滿意之後才生成真實影片。

影片模型每試一次都要花錢。在白模裡移動演員、換機位、改台詞都不必生成影片，所以先在這裡把戲定下來。

![ForeLens 工作區：左邊是劇組，中間是 3D 場景，下面是時間軸](docs/images/workspace-zh-TW.png)

> **早期版本（0.1.0）。** 從想法到真實影片的流程已經走通，功能仍在頻繁變動。還缺什麼請看[還沒做的](#還沒做的)。

## 能做什麼

| 步驟 | 做什麼 |
|---|---|
| 從任何素材開始 | 寫一個想法，或拖進劇本、圖片和其他檔案，輸入 `@` 就能點名其中一個 |
| 和劇組一起工作 | 編導寫劇本、拆劇本、分派工作；攝製搭場景、架機位、做影片；每個角色有一個演員。其他工作可以自己加 Agent |
| 看預演 | 每場戲都在 3D 裡播放，有演員、運鏡和剪輯。可以從任意機位看，也可以自由移動視角 |
| 看時間軸 | 每個演員的動作各占一行，對白和旁白就在下面。燈光、音效、音樂各有自己的行 |
| 聽台詞 | 在 macOS 上，台詞由電腦內建的語音唸出來，不同的人盡量用不同的聲音，不花錢 |
| 提修改意見 | 點畫面、劇本裡的一句話或時間軸上的一塊，寫下要改什麼，Agent 去改 |
| 提早發現問題 | ForeLens 依物理規則檢查動作，例如走得太快、人站進了桌子裡，並在時間軸上標出來 |
| 生成真實影片 | 攝製錄下白模影片，連同你的參考圖交給影片模型。每一場做出來的東西都在「結果展示」裡，哪裡要改就在上面批註。專案每多花 20 美元會先問你一次，這個數可以改 |
| 用程式碼算繪鏡頭 | 片名、圖表、螢幕畫面和抽象特效不需要影片模型。在分鏡下面選「程式碼算繪」，攝製就寫一個網頁，用這場戲自己的機位一格一格畫出來。不花錢，做好後按鏡頭順序和其他片段接在一起。 |

## 開始使用

目前還沒有安裝檔，需要從原始碼執行。

### 需要準備

| 項目 | 要求 |
|---|---|
| 電腦 | 在 Apple 晶片的 Mac 上開發和使用；自動檢查也會在 Windows 和 Linux 上啟動應用程式 |
| Node.js | 24 或更新版本 |
| AI Agent | 劇組靠它工作，用你自己的：[Claude Code](https://code.claude.com/docs)、[Codex](https://developers.openai.com/codex)、[OpenCode](https://opencode.ai)，或 [Agent Client Protocol](https://agentclientprotocol.com) 名單裡的其他 Agent。本機已經裝了的，ForeLens 能認出來；沒裝的，點一下就能安裝和登入。用哪家的帳號或 key，在 Agent 自己裡面設定 |
| Orime Token API key | 生成圖片、聲音和影片要用，做預演不需要 |

### 執行

```bash
git clone https://github.com/orime-org/forelens.git
cd forelens
corepack enable
pnpm install
pnpm dev
```

第一次開啟時，選擇由 Claude 還是 ChatGPT 來工作，以及專案存放在哪裡。你也可以先開啟示例，那是一部有三場戲的短片。

想要一個能直接點兩下開啟的應用程式（Apple 晶片的 Mac），執行 `pnpm package`，應用程式會產生在 `release/ForeLens.app`。

## 檔案都在你自己的電腦上

每個專案就是電腦上的一個普通資料夾，場景、3D 模型、聲音、對話和生成的影片都在裡面。Orime Token API key 加密保存在本機。會離開電腦的有兩樣：Agent 讀到的內容，透過你給它的帳號或 key 傳給它背後的模型，自己沒有搜尋的 Agent 查網頁時用 Bing 或 Google；要生成的內容，傳給 Orime Token。

## 語言

介面支援五種語言，隨時可以在設定裡切換：English、简体中文、繁體中文、日本語、한국어。你用什麼語言說話，劇組就用什麼語言回答。

## 還沒做的

- 把整部片子匯出成一支影片，目前只能一場一場匯出
- 貫穿多場戲的配樂
- macOS、Windows、Linux 的現成安裝檔
- Windows 和 Linux 上的台詞臨時配音

## 開發

ForeLens 用 TypeScript 撰寫，以 Electron、React 和 Three.js 為基礎。

| 指令 | 作用 |
|---|---|
| `pnpm dev` | 執行應用程式，改程式碼後自動重新整理 |
| `pnpm typecheck` | 型別檢查 |
| `pnpm test` | 單元測試 |
| `pnpm e2e` | 在真實應用程式裡跑端對端測試 |
| `pnpm package` | 打包出 `release/ForeLens.app` |

改程式碼的規則見 [AGENTS.md](AGENTS.md)，產品和架構文件（簡體中文）見 [docs/](docs/README.md)。歡迎到 [Issues](https://github.com/orime-org/forelens/issues) 回報問題、提出想法。

## 授權條款

[Apache License 2.0](LICENSE)。第三方軟體列在 [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES)。
