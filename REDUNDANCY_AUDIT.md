# 冗餘報告核驗與修復紀錄

核驗依據：目前工作樹及原始 `HEAD`。原報告的掃描基數可重現：17 個 CSS、22 個前端 JS、12 個 Worker JS，以及 24 個測試相關檔案（20 個單元測試、3 個 E2E 腳本、1 個瀏覽器 smoke shell），合計 75 個。

## 已修復

| 項目 | 修復與證據 |
| --- | --- |
| 全域函式覆寫鏈 | 用 `ChuheAppEvents` 訂閱取代 `render`、`pollRoom` 等包裝覆寫；busy UI 改訂閱 socket 操作事件；移除 `recordText` 覆寫。回歸測試掃描前端腳本，禁止重新引入覆寫。 |
| 象棋規則重複 | 人類與 AI 都使用 `ai-core.js`；`app.js` 不再保有第二套偽合法及將軍判定。 |
| 落子狀態更新重複 | 玩家、AI、沙盤共用 `applyMove`；移除舊 AI 備援的第二套棋盤更新。 |
| 棋譜跳手重複 | 棋譜控制、分析面板與進度滑桿共用 `jumpToReplay`。 |
| 名稱與超時文字重複 | 棋子字典共用 `names`；顏色/棋手名稱及超時結果由 `ChuheText` 格式化；`hasStarted` 集中於 app。 |
| Worker 工具函式散落 | `worker/shared.js` 集中房間代碼、token、顏色、對手方、房間查詢、JSON、資料庫錯誤及 405 回應等工具；歷史查詢也改用 `getRoom`。 |
| POST 重複讀取 body | 安全閘門、棋鐘、房間處理、裁決和回應裝飾共用 request-scoped JSON Promise。單元測試確認同一 context 只解析一次。 |
| 落子 POST 重複查 room | 棋鐘預檢載入的房間快照傳給落子處理；後置裁決/棋鐘使用已回傳的 state/revision。管線測試證明標準落子只查 2 次（預檢、最終生命週期裝飾），不再在各階段重複查詢。 |
| 心跳重複實作 | rooms 與 lifecycle 共用 `refreshHeartbeat`；GET 裝飾不再額外寫一次心跳，且以條件更新避免覆蓋較新的心跳。 |
| 房間清理與換邊分支 | 共用 lifecycle 清理；移除 rooms 中未使用的舊 `change-color` 實作，只保留專用換邊處理器。 |
| 測試重複 | 刪除與 `clock.test.js` 重複的 `game-state-hardening.test.js`；抽出 E2E harness 與 Service Worker 版本斷言 helper。 |
| 已確認的 CSS 死碼 | 移除未使用的主題變數及被取代的 king/reveal 動畫；刪除 `.in-game-color` 舊 `display:block` 宣告。 |

## 核驗後保留或不採納的建議

- `sealed-pulse`、`sealed-scan` 仍套用在 `.covered-capture`，是揭棋暗子吃子面板的現行動畫，不是死碼，因此保留。
- `clock-v2.mjs` 有「重開後保留棋鐘設定」的獨立覆蓋，不能由 game-state-hardening E2E 取代，因此保留。
- `prefers-reduced-motion` 分布在多個樣式檔；通用選擇器與元件專用選擇器的 specificity 不同，且各元件有自己的退化規則，不能只因存在通用規則就全部刪除。
- 「style.css 約 60% 死碼」無法由選擇器被覆蓋直接推出：基礎版面仍提供未被主題覆寫的結構與載入失敗時的樣式；本次只刪除可確認未引用的變數和動畫。
- CSS 17 檔合併成 4 檔、JS 22 檔合併成 6–7 檔屬打包/維護策略建議，不是已證實的執行錯誤。直接搬動 CSS 會改變 stylesheet 順序，合併 JS 也會改變目前 classic script 的全域詞法作用域與載入時序；本次先修掉耦合根因，保留功能模組邊界。
- 瀏覽器 smoke 腳本使用 Bash；此 Windows 環境沒有 `bash`，因此無法執行。此限制不影響下列單元、E2E 與 Worker dry-run 結果。

## 驗證

- `node --test`: 77 通過、0 失敗。
- `npm run test:e2e`: multiplayer、game-state-hardening、clock-v2 三個流程通過。
- `npm run build`: Wrangler dry-run 成功，讀取 43 個 assets。
- `npm run check:version`: 通過。
- `git diff --check`: 通過；PowerShell 顯示的 LF/CRLF 提示是 Git 換行格式警告。
