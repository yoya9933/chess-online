# 楚河棋局

![楚河棋局](https://yoya9933.page/assets/projects/chess.webp)

科技風線上中國象棋平台。**目前版本：v1.24.5**

正式站：<https://chuhe-xiangqi-online.sean8411.workers.dev>

## 核心能力

- 標準象棋／揭棋、伺服器權威棋規、裁決與 Chess Clock 2.0
- Durable Object + WebSocket 即時通知，D1 權威狀態與 polling fallback
- 正式觀戰、單機 AI 3.2.1：Iterative Deepening + Alpha-Beta + Transposition Table + Quiescence Search + Move Ordering + Piece-Square Tables + Piece-directed Move Generator + Opening Book
- AI 三段難度搜尋上限為簡單 2 ply、普通 6 ply、困難 9 ply；普通／困難思考時間仍維持 320ms／850ms，以更快的走法生成和低配置棋盤複製換取更高完成深度
- 標準象棋 Opening Book：開局階段依中炮、屏風馬、仙人指路、飛相等常見著法加權選擇；同一組開局著法即使順序不同或中間插入其他合法發展著，也能用 transposition matching 重新接回相同定式。AI 會記住各開局節點上一局的選擇，簡單／普通避免連續重複同一著，困難則降低重複著權重以兼顧棋力與變化
- AI 長將保護：單機 AI 會比對實際棋譜 history；重複將軍局面會降權，準備形成第三次相同長將時會優先改走其他合理著，真正將死不受影響
- `XQPGN/2` 棋譜：匯出／匯入 `.xqg`、逐手局面、點選跳手、註記、分析分支；分享棋譜會優先透過 Web Share API 分享 `.xqg` 檔案，避免大型棋譜文字超過手機分享 payload 限制
- Game State Hardening：悔棋／棋鐘／重連／重開／裁決的跨功能 regression tests
- 棋鐘支援 10/20/30 分鐘、3+2、10+5 與自訂時間；重新開局保留時間控制但重置雙方時間
- Timeout Finish Effect：時間歸零立即鎖盤，顯示「時間到／某方超時／某方勝」、專用音效，並同步給觀戰者與歷史／棋譜
- Match Panel UI：好友房間資訊、等待狀態、工具列，以及與 segmented control 同一垂直中心線的陣營選擇
- Solo Setup UI：名稱、房號與 AI 難度使用一致的暗色科技欄位，AI select 不再顯示瀏覽器原生白底外觀
- Responsive：手機橫向防溢出、Header 換列、房間工具／陣營窄螢幕 fallback、棋子字級縮放已收斂到單一 `responsive.css`，不再依賴額外 hotfix 樣式檔
- PWA shell 會刷新 enhancement loader，避免新版 UI 被舊 Service Worker cache 卡住
- 歷史對局、PWA、Responsive、Accessibility、安全與可觀測性

新版 `.xqg` 會保存完整 Replay 局面、註記與結束原因；舊 `XQPGN/1` 因原格式只有著法文字，系統只辨識而不虛構缺少的局面。

AI 搜尋統計可由瀏覽器執行 `ChuhePlatform.ai.lastSearch` 查看；最近一次 AI 決策來源可由 `ChuhePlatform.ai.lastDecision` 查看，會標示 `opening-book`、`search` 或 `perpetual-check-guard`，Opening Book 命中時也會標示 `sequence` 或 `transposition`。

## 驗證與部署

發新版只需執行 `npm run release:patch`，再提交並推送 `main`。GitHub Actions 會自動驗證、套用 D1 migration、部署 Cloudflare Worker，並建立對應版本的 Git tag 與 GitHub Release。

推送前可在本機執行 `npm run check:version`、`npm test`、`npm run test:e2e`、`npm run test:browser` 與 `npm run build`。

## 版本紀錄

請見 [`CHANGELOG.md`](./CHANGELOG.md) 與 GitHub Releases。

## 架構簡述

- **伺服器權威判定**：棋步合法性、裁決、棋鐘與勝負皆由伺服器判定，前端只送出操作意圖，避免作弊與狀態不一致。
- **即時同步**：Cloudflare Durable Object 管理房間狀態，WebSocket 推播棋步與事件；D1 保存權威狀態，並有 polling fallback 處理斷線重連。
- **單機 AI**：Iterative Deepening + Alpha-Beta 搜尋、Transposition Table、Quiescence Search 與 Opening Book，三段難度。

## 本地開發

需求：Node.js >= 22。

```bash
npm install
npm run dev        # wrangler dev，本地啟動
npm test           # 單元測試
npm run test:e2e   # 多人 / 棋鐘 / 狀態硬化端對端測試
npm run build      # wrangler deploy --dry-run
npm run deploy     # 部署至 Cloudflare Workers
```
