# 台灣交通違規簡訊報案工具

免費、開源的台灣交通違規簡訊報案工具，可查受理窗口、填表、產生草稿、預覽，並在使用者確認後打開系統簡訊 App。

本工具不會自動報案、不代寄簡訊，也不會在本站後端保存車牌或地址；本工具不是官方系統。

遠端 Agent 不能送出簡訊；只有使用者裝置上、開著本站的 Agent 能操表單。

別名：簡訊報案工具、交通違規簡訊報案工具。

**立即使用：[tools.pylot.dev](https://tools.pylot.dev)** · **原始碼：[GitHub](https://github.com/Willseed/report-via-mobile)**

[![Codacy Badge](https://app.codacy.com/project/badge/Grade/df9a6a592af94cb298384bede0f5ef7f)](https://app.codacy.com/gh/Willseed/report-via-mobile/dashboard?utm_source=gh&utm_medium=referral&utm_content=&utm_campaign=Badge_grade)
[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/Willseed/report-via-mobile/badge)](https://securityscorecards.dev/viewer/?uri=github.com/Willseed/report-via-mobile)
[![OpenSSF Baseline](https://www.bestpractices.dev/projects/11934/baseline)](https://www.bestpractices.dev/projects/11934)
![Build Status](https://github.com/Willseed/report-via-mobile/actions/workflows/ci.yml/badge.svg)
![CodeQL](https://github.com/Willseed/report-via-mobile/actions/workflows/codeql.yml/badge.svg)
![License](https://img.shields.io/github/license/Willseed/report-via-mobile)
![Dependabot](https://img.shields.io/badge/dependabot-enabled-blue?logo=dependabot)

流程：GPS／地址 → 地區 → 警政受理單位 → 填表 → 簡訊草稿 → 使用者確認。

本工具沒有帳號系統，也不會把報案內容存到專案自有後端。定位座標僅在使用者同意後送至 OpenStreetMap Nominatim 反查地址。本工具與內政部警政署或各級警察局無官方隸屬關係。

## 可以用它做什麼？

- 透過 GPS 取得目前位置並轉換成地址，也可以直接手動輸入地址。
- 依行政區找出承辦警察機關與簡訊號碼；適用臺北、新北、桃園、臺中、臺南、高雄等臺灣縣市。
- 快速選擇違規情形，並視需要加入車牌號碼。
- 先預覽完整簡訊草稿，再開啟裝置的系統簡訊 App。
- 將網站安裝成 PWA，並在基本功能上支援離線使用。
- 相容瀏覽器可在本站開啟時提供 5 個 WebMCP 工具；沒有遠端 MCP transport。

## 使用方式

1. 輸入事發地址，或允許瀏覽器使用定位功能。
2. 確認工具自動帶入的行政區與警察機關。
3. 選擇違規情形；若知道車牌號碼，也可以一併填寫。
4. 檢查簡訊預覽內容。
5. 開啟手機簡訊 App，確認收件人與內容後自行送出。

> 本工具只負責查受理窗口、填表與產生簡訊草稿，不會在背景自動報案或代寄簡訊。實際內容與是否送出，均以手機
> 簡訊 App 中的最後確認為準。

## 隱私與資料流

本專案是靜態網站，沒有帳號系統或專案自有的後端 API。手動輸入的報案內容由瀏覽器
組合，之後透過 `sms:` 連結交給裝置的簡訊 App。

如果使用 GPS 定位，瀏覽器會先徵求定位權限，並將座標傳送至
[OpenStreetMap Nominatim](https://nominatim.openstreetmap.org/) 以取得地址。若不希望使用
定位服務，可以直接手動輸入地址。

表單與短期反查快取只在目前頁面的記憶體中使用。新版 Service Worker 不再持久快取
Nominatim 的請求與地址回應，並在啟動時嘗試清除舊版定位快取。瀏覽器本身與
Nominatim 仍可能依各自政策處理網路請求資料；如需清除本站既有資料，可使用瀏覽器的
「清除網站資料」功能。

## 給開發者

### 技術架構

- Angular 22：standalone components、signals、strict mode
- Angular Material 3
- Vitest + jsdom、Playwright
- OpenStreetMap Nominatim 反向地理編碼
- GitHub Pages 靜態網站與 Cloudflare Worker

更完整的系統組成、資料流與設計限制，請參閱
[架構文件](./docs/architecture.md)。

### 本機開發

使用 Node.js 26.15.0 LTS（版本集中於 `.nvmrc`）及 npm 11.21.1，與 CI 一致。

```bash
nvm install
nvm use
npm install --global npm@11.21.1
npm ci
npm start
```

開啟 <http://localhost:4200/>。正式版建置輸出位於
`dist/report-via-mobile/browser/`。
正式發布請使用 `npm run build -- --configuration production`，讓建置流程產生
嚴格的樣式 CSP 並同步 PWA 校驗值；直接執行 `ng build` 不包含這個步驟。

### 品質檢查

| 指令 | 用途 |
| --- | --- |
| `npm test` | 執行單元測試 |
| `npm run test:coverage` | 執行單元測試並產生覆蓋率 |
| `npm run lint` | 檢查 TypeScript |
| `npm run lint:styles` | 檢查 SCSS |
| `npm run e2e` | 執行 Playwright 端對端測試 |
| `npm run e2e:csp` | 對已建置的正式版驗證嚴格 CSP、離線快取與 PWA 更新 |
| `npm run build` | 建置正式版網站 |
| `npm run build:analyze` | 在本機分析 bundle，不改變部署設定 |
| `npm run quality` | 依序執行 lint、樣式檢查、覆蓋率與建置 |

## 參與專案

歡迎回報問題、改善文件或提交程式碼。開始前請先閱讀
[貢獻指南](./CONTRIBUTING.md)與[行為準則](./CODE_OF_CONDUCT.md)。新功能與錯誤修正原則上
應包含測試；若不適合自動化測試，請在 pull request 中說明原因。

合併至 `main` 前，pull request 必須通過必要檢查並取得核准。維護者也應依
`CODEOWNERS` 政策確認適當的審查者，即使目前分支規則未強制要求
`require_code_owner_reviews`。

## 安全、治理與專案透明度

本專案保留可公開檢查的安全政策、治理方式與開發證據，以符合 OpenSSF Baseline
與安全開源專案的實務要求。

| 資訊 | 文件 |
| --- | --- |
| 安全漏洞私下回報方式與支援版本 | [SECURITY.md](./SECURITY.md) |
| 貢獻流程與程式碼審查要求 | [CONTRIBUTING.md](./CONTRIBUTING.md) |
| 專案角色與決策方式 | [GOVERNANCE.md](./GOVERNANCE.md) |
| 社群行為準則 | [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) |
| 安全需求與非目標 | [docs/security-requirements.md](./docs/security-requirements.md) |
| 威脅模型、緩解措施與證據 | [docs/assurance-case.md](./docs/assurance-case.md) |
| 未來 12 個月規劃 | [docs/roadmap.md](./docs/roadmap.md) |
| 系統架構與信任邊界 | [docs/architecture.md](./docs/architecture.md) |

**請勿在公開 issue 中揭露安全漏洞。** 請依
[安全政策](./SECURITY.md)提供的私人管道回報。

目前版本為 **1.0.0**，發布日期為 **2026-03-13**。

## 部署與進階探索設定

網站會在 `main` 通過 GitHub Actions 後，自動建置並部署至 GitHub Pages。
網站文案集中在 `site-copy.json`；執行 `npm run generate:site-copy` 會同步產出 `src/index.html`、
`public/index.md`、`public/llms.txt`、`public/auth.md`、Agent Skill 與探索 metadata。
由於 GitHub Pages 只能提供靜態檔案，部分 HTTP 回應標頭與內容協商由 Cloudflare Worker 補足。

<details>
<summary>給維護者：AI／代理程式探索資源與 HTTP Link 設定</summary>

專案提供以下靜態探索資源：

- `/llms.txt`：給大型語言模型與代理程式的精簡產品說明與文件連結。
- `/index.md`：供代理程式與純文字客戶端閱讀的 Markdown 首頁。
- `/.well-known/api-catalog`：公開資源的機器可讀目錄。
- `/.well-known/ai-catalog.json`：供 ARD／AI Catalog registry 索引的能力清單與代表查詢。
- `/.well-known/ard.json`：目前 ARD 規格使用的同內容 discovery alias。
- `/.well-known/poppy.json`：Personal Agent Protocol 網站探索文件。`protocol_version` 為 `0.1`，只宣告 `web: {}`，沒有 `auth.issuer`、登入或對話端點。
- `/.well-known/oauth-protected-resource`：公開資源的 OAuth Protected Resource Metadata。
- `/.well-known/oauth-authorization-server`：包含 anonymous/no-credential `agent_auth` registration profile 的 OAuth metadata。
- `/.well-known/agent-skills/index.json`：機器可讀的使用者能力摘要。
- `/.well-known/mcp/server-card.json`：宣告本專案沒有託管 MCP transport 的 server card。
- `/.well-known/http-message-signatures-directory`：Web Bot Auth 公鑰目錄（JWKS），供接收端驗證本站簽署的 bot 或 agent 請求。
- `/auth.md`：授權與資料使用限制說明。
- `/.well-known/search`：Search for Agents。用 `q` 搜尋公開文件，回傳 Markdown。

相容的瀏覽器代理程式也可能透過 `navigator.modelContext` 取得瀏覽器 WebMCP 工具；
這些工具不構成託管 MCP server 或受保護 API。工具只有 `list_violation_types`、
`lookup_station`、`set_report_form`、`preview_sms`、`open_sms_composer`，且只在本站已開啟的
使用者裝置上可用。`src/index.html` 提供供客戶端探索的 HTML tags。`public/_headers` 會複製到建置輸出，
可供支援該慣例的主機使用；GitHub Pages 只會將它當成靜態檔案。

`worker/link-headers.ts` 由 `wrangler.toml` 設定於 `tools.pylot.dev/*`，負責附加首頁的
RFC 8288 `Link` 回應標頭。當首頁請求明確偏好 `Accept: text/markdown` 時，它會提供
`/index.md`；若靜態來源沒有公開 dot-directory assets，也會直接提供 ARD manifests、
`/.well-known/poppy.json`、`/.well-known/oauth-protected-resource`、
`/.well-known/oauth-authorization-server` 與
`/.well-known/http-message-signatures-directory` 作為 edge fallback。目錄的媒體類型是
`application/http-message-signatures-directory+json`。Worker secret `WEB_BOT_AUTH_PRIVATE_JWK`
為對應的 Ed25519 私鑰 JWK 時，目錄回應會附上 RFC 9421 `Signature` 與 `Signature-Input`
（tag 為 `http-message-signatures-directory`，涵蓋 `@authority` 與 `Content-Digest`）。
沒有這把 secret，或 secret 與已發布公鑰不符時，仍回傳公鑰且不簽名。私鑰不進版本庫，也不進瀏覽器。
本站沒有伺服器端爬蟲；Nominatim 查詢由使用者的瀏覽器送出，不會使用這把金鑰。
`/index.md`、`/llms.txt`、`/auth.md` 與所有 `/.well-known/*` 文件使用
`Access-Control-Allow-Origin: *`，且不使用 credentials。這些文件只允許 GET、HEAD、OPTIONS。
`/.well-known/search` 由 Worker 直接回答，沒有對應的靜態檔；只部署 GitHub Pages 時這個路徑會 404。
它接受 GET、HEAD、OPTIONS 與 QUERY，依公開文件做關鍵字搜尋並回傳 Markdown。
這個實作沒有開啟 Cloudflare 的 Search for Agents 或 AI Search。若日後在儀表板開啟，可能與 Worker 的回應重疊。

首頁的 `Link` 回應包含：

- `rel="ai-catalog"` → `/.well-known/ai-catalog.json`
- `rel="ard"` → `/.well-known/ard.json`
- `rel="api-catalog"` → `/.well-known/api-catalog`
- `rel="describedby"` → `/.well-known/poppy.json`
- `rel="describedby"` → `/.well-known/oauth-protected-resource`
- `rel="service-desc"` → `/.well-known/oauth-authorization-server`
- `rel="service-desc"` → `/.well-known/agent-skills/index.json`
- `rel="service-desc"` → `/.well-known/mcp/server-card.json`
- `rel="alternate service-doc"` → `/index.md`
- `rel="alternate"` → `/llms.txt`
- `rel="manifest"` → `/manifest.webmanifest`
- `rel="service-doc"` → `/auth.md`
- `rel="service-doc"` → GitHub repository documentation

本專案沒有受保護的 server-side API、登入流程或 token 發行服務。PRM 宣告公開的
`public` scope，並指向同源的 authorization-server metadata；其中 `agent_auth` 只描述
anonymous/no-credential 的公開使用方式，不會核發 OAuth token、API key 或其他 bearer credential。
`poppy.json` 因此只做網站探索，不宣告 issuer，也不列出 token、revocation、authorization 或 device endpoint。
MCP server-card 的 `transport` 維持 `null`；工具僅是瀏覽器 WebMCP。

`main` 的 **Deploy to GitHub Pages** workflow 會先執行完整建置、前端測試及 Worker
測試，再以同一個 commit 依序部署 Cloudflare Worker 與 GitHub Pages。手動執行也僅
接受 `main`；一次只會有一個正式部署執行。發布後先確認 PWA 清單雜湊與建置檔案一致，
再逐位元組比對 Edge 回傳的 PWA 資源，並檢查公開文件與安全標頭。Worker 先部署並直接
轉送 Pages 的公開文件，使過渡期間的文件位元組仍與當時的 PWA 清單一致。

維護者需將 `CLOUDFLARE_ACCOUNT_ID`、`CLOUDFLARE_API_TOKEN` 設定為 GitHub repository
secrets。Worker job 由 workflow 限制只在 `main` 執行，不使用獨立 environment 或人工
部署審核。Cloudflare token 應只授予本 Worker 與對應 zone 所需的部署權限。目錄簽名另外需要
Worker secret `WEB_BOT_AUTH_PRIVATE_JWK`。私鑰檔放在
`~/.config/report-via-mobile/web-bot-auth-private.jwk`（權限 0600），用
`npx wrangler secret put WEB_BOT_AUTH_PRIVATE_JWK` 寫入，不要提交到 Git。Cloudflare
Bot Submission Form 要在儀表板手動送出。
`github-pages` environment 限制為 `main`。Pages 產物先在獨立 job 上傳，發布 job 再等待清單更新後部署；發布 job 必須等待 Worker job 與產物上傳都成功。不要在同一次 workflow run 裡重複上傳 `github-pages`，否則 `deploy-pages` 會因為同名產物超過一份而失敗。
這些 GitHub／Cloudflare 帳號設定無法由此儲存庫檔案自行建立。

目前 Edge 驗證在正式發布後執行，失敗時會讓 workflow 呈現失敗並要求維護者處理。
若要在正式發布前阻擋 Edge 整合錯誤，仍需提供受控的 staging 網域與對應部署環境。

</details>

<details>
<summary>給維護者：DNS for AI Discovery（DNS-AID）</summary>

可部署的 origin 是 `tools.pylot.dev`（參考 `public/CNAME`、`wrangler.toml` 與
`src/index.html`）。此 repository 包含 GitHub Pages 與 Cloudflare Worker 設定，但沒有
`pylot.dev` zone 的 authoritative DNS-as-code；以下記錄必須在 DNS provider 或 zone
repository 發布，部署 App 本身不會建立記錄。

相關探索資源：

- `https://tools.pylot.dev/.well-known/api-catalog`
- `https://tools.pylot.dev/.well-known/ai-catalog.json`
- `https://tools.pylot.dev/.well-known/ard.json`
- `https://tools.pylot.dev/.well-known/poppy.json`
- `https://tools.pylot.dev/.well-known/agent-skills/index.json`
- `https://tools.pylot.dev/.well-known/http-message-signatures-directory`

為組織索引發布一筆經 DNSSEC 簽署的 ServiceMode SVCB record：

```dns
_index._agents.tools.pylot.dev. 3600 IN SVCB 1 tools.pylot.dev. (
  alpn=h2
  port=443
  endpoint="/.well-known/api-catalog"
  well-known="api-catalog"
)
```

`endpoint` 會解析至上述 API catalog，並由它連至 agent skills index。

如果 DNS provider 只提供相容 SVCB 的 `HTTPS` RR type，請以 `HTTPS` record 輸入相同
owner name 與 RDATA；除非 DNS-AID 最終草案要求，否則不要同時發布 SVCB 與 HTTPS。
請保持 `pylot.dev` 的 DNSSEC 啟用，並在 registrar 發布 DS record。若未來加入
DANE/TLSA records，它們也必須經 DNSSEC 簽署。

目前不要發布 `_a2a._agents.tools.pylot.dev`：本專案尚未實作 Agent-to-Agent server
endpoint。實作後再加入獨立的 ServiceMode record，設定 `alpn=a2a,h2` 並將 `endpoint`
指向真正存在的 endpoint。

</details>

## 授權

本專案採用 MIT License，詳見 [LICENSE](./LICENSE)。
