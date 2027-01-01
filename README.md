<div align="center">

# 楚河棋局 · Chuhe Xiangqi Online

**科技風線上中國象棋平台 — 支援雙人即時聯機、單機 AI、揭棋、棋鐘 2.0、棋譜回放與沙盤推演**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-chuhe--xiangqi--online-0ea5e9?style=for-the-badge&logo=cloudflare&logoColor=white)](https://chuhe-xiangqi-online.sean8411.workers.dev)
![Version](https://img.shields.io/badge/version-v1.24.5-6366f1?style=flat-square)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare%20Workers-F38020?style=flat-square&logo=cloudflareworkers&logoColor=white)
![Cloudflare D1](https://img.shields.io/badge/Cloudflare%20D1-SQLite-F38020?style=flat-square&logo=cloudflare&logoColor=white)
![WebSocket](https://img.shields.io/badge/Durable%20Objects-WebSocket-14b8a6?style=flat-square)
![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22-339933?style=flat-square&logo=node.js&logoColor=white)

<br />

![楚河棋局](https://yoya9933.page/assets/projects/chess.webp)

</div>

---

## 核心功能

### 對戰與規則引擎
- **標準象棋與揭棋**：完整伺服器權威棋規判定、和棋／認輸／長將裁決與 Chess Clock 2.0。
- **重複局面**：單機與線上均以走棋後的局面計算，第三次出現相同局面與行棋方時，檢查兩輪內的每一手。單方連續將軍判負。長捉採保守判定，僅在單方持續追捉同一枚無根明子、該子每次都移走避捉且不能反吃時判負，排除將帥、兵卒與互捉。其餘重複局面判和。
- **即時聯機與正式觀戰**：以 Cloudflare Durable Objects + WebSocket 即時推播棋步與事件，搭配 D1 權威狀態儲存與 polling fallback 處理斷線重連。
- **Chess Clock 2.0 與超時結算**：支援 `10 / 20 / 30` 分鐘、`3+2`、`10+5` 與自訂時間控制；時間歸零即時鎖盤、播放專用音效並同步給觀戰者與歷史棋譜，重新開局時保留時間設定並重置雙方計時。
- **Game State Hardening**：涵蓋悔棋、棋鐘、斷線重連、重開局與裁決流程的跨功能回歸測試。

### 單機 AI 3.2.1
- **搜尋架構**：獨立 Web Worker 執行 Iterative Deepening + Alpha-Beta 剪枝 + Transposition Table + Quiescence Search + Move Ordering + Piece-Square Tables + Piece-directed Move Generator。
- **三段難度配置**：搜尋上限為簡單 `2 ply`、普通 `6 ply`、困難 `9 ply`；普通／困難思考時間維持 `320ms`／`850ms`，透過更快的走法生成與低配置棋盤複製提升完成深度。
- **標準象棋 Opening Book**：涵蓋中炮、屏風馬、仙人指路、飛相等常見開局定式，支援 **Transposition Matching**（相同著法可交換順序，出現其他著法、吃子、被將軍或自訂開局時改用搜尋），並記錄上一局選擇以降低重複開局。
- **長將保護**：比對實際棋譜歷史，重複將軍局面自動降權，準備形成第三次相同長將時優先改走其他合理著（真正將死照常成立）。
- **搜尋除錯介面**：可在瀏覽器主控台透過 `ChuhePlatform.ai.lastSearch` 查看搜尋統計，並以 `ChuhePlatform.ai.lastDecision` 檢視決策來源（`opening-book`、`search`、`perpetual-check-guard` 及 `sequence`／`transposition` 命中類型）。

### 棋譜、介面與 PWA
- **`XQPGN/2` 棋譜系統**：支援 `.xqg` 匯出／匯入、逐手局面回放、點選跳手、對局註記與分析分支，向下相容舊版 `XQPGN/1`；手機端優先透過 Web Share API 分享 `.xqg` 檔案。
- **暗色科技介面與響應式設計**：整合 Match Panel（好友房間、工具列、陣營切換）、Solo Setup 與單一 `responsive.css` 行動版排版管理，並具備歷史對局、無障礙支援與 PWA（含 Service Worker 快取刷新機制）。

---

## 系統架構

- **伺服器權威判定**：所有棋步合法性、裁決、棋鐘與勝負皆由 Cloudflare Worker 判定，前端僅送出操作意圖，確保對局公平與狀態一致。
- **即時狀態同步**：Cloudflare Durable Object（`RoomRealtime`）管理房間即時連線與 WebSocket 廣播，Cloudflare D1（SQLite）保存房間、對局歷史與局面紀錄，並提供 polling fallback。
- **純淨無框架前端**：前端採原生 JavaScript／CSS 模組化載入，輕量且易於離線快取。

---

## 專案結構

```text
chess-online/
├── worker/                 # Cloudflare Worker 後端（規則、裁決、棋鐘、房間、即時同步、安全與觀測）
├── public/                 # 前端介面、單機 AI 引擎、棋譜系統、觀戰、PWA 與響應式樣式
├── drizzle/                # Cloudflare D1 SQL 資料庫遷移檔
├── test/                   # Node.js 單元測試（規則、AI、棋鐘、裁決、即時同步、UI 與安全）
├── e2e/                    # 端對端測試（多人聯機、狀態硬化、棋鐘 v2、瀏覽器煙霧測試）
├── scripts/                # 版本檢查與同步腳本
├── wrangler.jsonc          # Cloudflare Workers / D1 / Durable Objects 設定
└── CHANGELOG.md            # 完整版本更新紀錄
```

---

## 本地開發與測試

環境需求：**Node.js >= 22**

```bash
# 安裝依賴
npm install

# 啟動本地開發伺服器（wrangler dev）
npm run dev

# 執行單元測試
npm test

# 執行端對端測試（多人 / 狀態硬化 / 棋鐘 v2）
npm run test:e2e

# 執行瀏覽器煙霧測試
npm run test:browser

# 檢查版本一致性與模擬建置
npm run check:version
npm run build
```

---

## 版本發布與部署

發佈新版本只需執行：

```bash
npm run release:patch
```

提交並推送至 `main` 後，GitHub Actions（`.github/workflows/deploy-cloudflare.yml`）會自動執行驗證、套用 D1 migration、部署 Cloudflare Worker，並建立對應版本的 Git tag 與 GitHub Release。如需手動部署可執行 `npm run deploy`。

完整版本歷史請見 [`CHANGELOG.md`](./CHANGELOG.md) 與 [GitHub Releases](https://github.com/yoya9933/chess-online/releases)。
