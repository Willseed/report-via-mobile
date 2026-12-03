---
name: dependabot-consolidated-upgrade
description: >
  彙總 Dependabot 套件升級 PR 並處理安全相關升級，一次升到位後開一個彙總 PR。使用時機：使用者要求「升級套件」「彙總 Dependabot PR」「處理漏洞升級」時；Dependabot 累積多個升級 PR 造成合併衝突時；需要確認 npm 漏洞狀態（Dependabot alerts / npm audit）時。本 skill 屬於 report-via-mobile 專案，反映其雙 manifest（根目錄 + .github/npm）與 Angular 生態版本鎖定特性。
---

# Dependabot 彙總升級 - 套件升級 PR 彙總與漏洞升級

## 概述

Dependabot 每週（週一 02:00 Asia/Taipei）為本專案開出多個獨立升級 PR（npm 上限 10 個、Actions 上限 5 個）。逐一合併既慢又容易互相衝突（Angular 各套件版本錯開時 `npm install` 會 eresolve 失敗）。本 skill 將整個流程標準化：**蒐集 → 彙總到最新版 → 驗證 → 開一個彙總 PR → 標記 supersedes**。

## 關鍵背景知識

### 專案特性
- **雙 npm manifest**：根目錄 `package.json` + `.github/npm/package.json`（npm 工具鏈專屬，由 `.github/scripts/install-npm-cli.mjs` 使用）。兩邊都要檢查 `npm audit`。
- **Actions 一律 SHA pin**：workflow 中 `uses:` 的格式是 `action@<full-sha> # vX.Y.Z`。升級時必須取 Dependabot 分支上的新 SHA，不可只改成 tag。
- **版本鎖定策略**：Angular 家族使用精確版本（`22.3.0` 無前綴）；其餘用 `^` / `~`。彙總升級時 Angular 家族 12 個套件（core、cdk、common、compiler、animations、forms、localize、material、platform-browser、router、service-worker、build、cli、compiler-cli）**必須同版**，否則 peer 解析衝突。
- **angular-eslint 與 @angular/* 版本獨立**：`angular-eslint` 家族（builder、eslint-plugin、eslint-plugin-template、template-parser、angular-eslint 5 個套件）版本號軌道不同（22.8.0 ≠ 22.3.0），分開查。
- **`overrides` 區塊**：`package.json` 有大量安全修補 overrides，與升級無關、不要動；npm install 後確認 audit 仍為 0。
- **Vitest + jsdom 測試**：`npm test`（ng test）；驗證務必用 `npx ng test`，直接跑 `npx vitest run` 不會載入 Angular 測試環境（會誤報 "Need to call TestBed.initTestEnvironment()"）。

### 常見版本耦合陷阱
| 套件 | 耦合關係 |
|------|----------|
| `stylelint-config-standard-scss` | peer 要求對應 major 的 `stylelint`（v18 ↔ stylelint ^18）。Dependabot 只會開 config 的 PR，**stylelint 必須同 PR 一起升**，否則 eresolve。 |
| `@angular/material` | peer 綁定明確的 `@angular/cdk` 版本（22.3.0 ↔ cdk 22.3.0），必須同升。 |
| `typescript-eslint` / `eslint` | peer 允許 ^8.57.0 \|\| ^9 \|\| ^10，可獨立升。 |
| `@playwright/test` 與 `playwright` | 兩個 devDeps 都存在，版本要保持一致。 |

### 修補版與呼叫端不相容時，alert 仍須關閉

advisory 的 `first_patched_version` 若是 breaking major，而鎖定的上游仍宣告易受影響範圍，且呼叫端依賴舊 API，則**不要**為了讓 `npm audit` 變 0 而升上該 major。這種 alert 也不能留在 `open`，也不能只寫在 PR 說明裡。

1. 查最新上游是否已宣告修補範圍（工具鏈要查 npm CLI 壓縮檔內的 `dependencies`，不只查 `npm view npm version`）。已宣告就一起升，並跑 `.github/scripts/setup-npm.test.mjs`。
2. 尚未宣告時，manifest 維持上游範圍，lockfile 只解析到該範圍內最新版。
3. 立刻 dismiss，不要等合併。做完再查一次 `state=open`。重新掃描會為同一個套件開出新的 alert 編號，舊編號的 dismiss 不會涵蓋它們：

```bash
gh api --method PATCH "repos/Willseed/report-via-mobile/dependabot/alerts/<number>" \
  -f state=dismissed \
  -f dismissed_reason=tolerable_risk \
  -f dismissed_comment='<呼叫端、上游版本限制、重新打開條件>'
```

4. 修補版仍落在現有 major，或落在 `patchedRuntimeDependencies` 已審查的 major 內時，必須抬高該 pin 與 lockfile。這類 alert **不可** dismiss；它們在彙總 PR 合併後由 Dependabot 自動關閉。

目前只有工具鏈 `tar` 適用第 2–3 步：

| 套件 | 不能跟著修補版走的原因 | 重新打開條件 |
|------|------------------------|--------------|
| 工具鏈 `tar` | advisory 要求 `>= 8`。8.x 的 `tar.x` / `tar.t` / `tar.extract` 回傳 Promise，不再是 Minipass stream。`install-npm-cli.mjs`、pacote `fetcher.js`、npm CLI `lib/utils/tar.js`、node-gyp 都把回傳值當 stream。npm 12.2.3 仍宣告 `tar@^7.5.22`；manifest 改掉這個範圍會讓 CLI 身分檢查失敗。 | npm CLI 的 `dependencies.tar` 改成相容的 8.x 範圍，且上列呼叫端已改用該 API |

### Angular 小版升級可能觸發的全域型別衝突
Angular 22.3 起在 `@angular/core` 內建 WebMCP 規格全域型別（`types/core.d.ts` → `third_party/webmcp-types`），對 `Document.modelContext` 做 `readonly modelContext?: WebMCP.ModelContext` 宣告。若專案端 `declare global` 重複宣告同名屬性，會出現 TS2687（modifiers 不同）與 TS2717（型別不同）。處理方式見以下升級步驟第 6 步。

## 工作流程

### 1. 盤點現況
```bash
# 同步 main、列出開放中的 Dependabot PR
git pull --ff-only origin main
gh pr list --json number,title,headRefName,state --search "author:app/dependabot"

# 列出未關閉的 Dependabot alerts。有 alert 就必須在本輪關閉：
# 修補版相容則升級；不相容則依「修補版與呼叫端不相容」dismiss，不可留 open。
gh api "repos/Willseed/report-via-mobile/dependabot/alerts?state=open" \
  --jq '.[] | {number, package: .security_vulnerability.package.name, manifest: .dependency.manifest_path, patched: .security_vulnerability.first_patched_version.identifier}'
npm audit --omit=dev   # 根 manifest
npm audit              # 含 dev
cd .github/npm && npm audit   # 工具鏈 manifest
```

### 2. 取得每個 PR 的實際升級內容
```bash
gh pr diff <number> | grep -E '^diff|^ +'   # 看 package.json 精確的目標版本
```

### 3. 查詢最新版本，決定彙總目標
**原則：升到家族最新版而非 Dependabot 提的版本**（Dependabot 依 lockfile 當下計算，往往落後 registry 數個 patch），合併後舊 PR 自動失效。
```bash
npm view <pkg> version        # 各套件最新版
npm view <pkg>@<ver> peerDependencies   # 確認 peer 耦合
```

### 4. 建彙總分支
```bash
git checkout -b chore/deps-consolidated-upgrades-$(date +%Y%m%d)
```

### 5. 更新 package.json 後重裝
- Angular 家族統一改為最新版（精確版本）；其餘依 coupling 陷阱表同升。
- 若出現 eresolve：**先確認不是版本錯開造成**；若是殘留混合狀態，`rm -rf node_modules package-lock.json && npm install`。
- `package.json` 的 `overrides` 不可更動。

### 6. 掃描升級造成的型別破壞
```bash
npx ng test 2>&1 | head -60   # 先看 build 階段 TS 錯誤
```
若出現 TS2687/TS2717 且指向全域屬性宣告（如 `Document.modelContext`）：
- Angular 已內建該屬性 → 移除專案端對該 host（Document）的重複 `declare global` 宣告。
- Angular 未涵蓋的 host（如 `Navigator`）→ 保留宣告，型別改用 `WebMCP.ModelContext` 交錯補齊：
  ```typescript
  type RuntimeModelContext = WebMCP.ModelContext & { provideContext?(…): void };
  ```
- 執行期防禦（`isModelContext` 型別守衛）維持不變，行為不變、僅型別層調整。

### 7. 完整驗證（順序執行）
```bash
npm run lint          # ESLint
npm run lint:styles   # Stylelint（stylelint 升 major 後尤其重要）
npx ng test           # Vitest + jsdom（須為 0 失敗）
npm run build         # production build；budget 警告可接受、Error 不可
npm audit             # 根目錄兩個 audit 須為 0。工具鏈只允許「修補版與呼叫端不相容」表中的套件
```

### 8. Actions SHA pin 升級（若有 Dependabot Actions PR）
```bash
git fetch origin <dependabot-branch>:refs/remotes/origin/<dependabot-branch>
git show origin/<dependabot-branch>:<workflow-path> | grep "uses:"   # 取新 SHA + 註解版本
```
僅替換 workflow 中該行的 `uses:` 值（SHA 與註解版本同步更新）。

### 9. Commit、Push、開彙總 PR
- Commit message：`chore(deps): 彙總 Dependabot 套件升級並升級安全動作`，列出各家族版本變化與被取代的 PR 編號，結尾加 `Supersedes #660 ... #670`。
- PR body 用 `.github/pull_request_template.md` 原樣結構，Change type 勾 **Security or dependency update**，Validation 逐項附結果（指令 + 通過/失敗，不可只列指令），Related issue 註明 Supersedes 的 PR。
- 合併後立刻列出仍開放的 PR。被取代的 Dependabot PR 常常不會自己關。先在每個 PR 留言 `@dependabot rebase`；數分鐘後仍開著就 `gh pr close`，註明已被哪個彙總 PR 合併。不要留到下一次排程。
- 相容修補的 alerts 可能在 dependency graph 已是修補版之後仍顯示舊的 `version_requirement`。公開 API 不能把 alert 標成 fixed，也不要因此 dismiss。到 Security → Dependabot alerts 選 **Refresh Dependabot alerts**（每個倉庫每小時一次），再確認 `state=open` 為 0。

## 驗收標準
- 一個彙總 PR 覆蓋全部開放的 Dependabot PR。
- lint / lint:styles / ng test / build 全綠。根目錄 `npm audit` 為 0。
- 不相容 major 的 Dependabot alerts 在開 PR 時已是 `dismissed` / `tolerable_risk`。相容修補（含工具鏈 `glob`、`minimatch`）不可 dismiss。合併並重新整理 alerts 後，`state=open` 為 0，被取代的 Dependabot PR 也是 0。
- Actions 仍為 SHA pin 格式。
- 工作樹乾淨、無殘留 stash。
