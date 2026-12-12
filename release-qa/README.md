# G204 離線匯出收件

使用 Node.js 24，從本工單根目錄執行。`versions.json` 登錄 `docs` 與 `dist` 的入口和相依檔。各次取證指定新目錄，保留歷次收件、原始下載和基準。

## 元件重跑與稽核

```powershell
$qa = './new_files/release-qa'
$lane = 'docs'
$out = "./evidence/$lane-component-next"
node "$qa/component.mjs" "$qa/versions.json" $lane $out
node "$qa/intake.mjs" audit "$qa/versions.json" "$out/receipt.json" "$out/reference.json"
```

將 `docs` 換成 `dist` 可驗另一建置。兩版都要重算入口與相依檔指紋，交初次、重試、換姿勢、換毛色四件 GLB，以及四組原函式繪字紀錄。基準須有同版的種子、姿勢和毛色三組實體摘要。卡片 PNG 另走瀏覽器實測。

## 瀏覽器採證與完整稽核

```powershell
$qa = './new_files/release-qa'
$chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
$lane = 'docs'
$out = "./evidence/$lane-browser-next"
node "$qa/capture.mjs" "$qa/versions.json" $lane $chrome $out
$ref = node "$qa/intake.mjs" reference "$qa/versions.json" "$out/receipt.json"
if ($LASTEXITCODE -ne 0) { throw '瀏覽器基準未建立' }
[IO.File]::WriteAllLines((Join-Path $PWD "$out/reference.json"), [string[]]$ref)
node "$qa/intake.mjs" audit-normal "$qa/versions.json" "$out/receipt.json" "$out/reference.json"
node "$qa/intake.mjs" audit "$qa/versions.json" "$out/receipt.json" "$out/reference.json"
```

1. `capture` 透過 DevTools 只提供唯讀的本機版別檔，記入口、JavaScript 和 CSS 的回應碼及 SHA-256。取證以實際按鈕操作重建固定種子。首個同步待機影格時間設為零，載入後還原時計並保持停格，用來逐位元比較同一姿勢。
2. `reference` 用桌面初次、重試、換姿勢、換毛色的八件成品建立六筆摘要。比對同版 GLB 幾何、色盤及 PNG 摘要、肖像、色票，並驗證姿勢與毛色變化。作業系統或字型變動時需重建當地基準，卡片頁尾日期仍保有獨立摘要。
3. `audit-normal` 需交桌面及模擬手機共十二件下載，並交取消、重試及三類缺支援的零下載證據。`audit` 另要求完整快速重送與舊卡探測。只有 `audit` 可回報完整收件結果。
4. 舊卡探測先讀畫面實際姿勢。若姿勢沒有切換，收件標記 `not-reproduced`，只留鍵盤與前後觀測。重送時每個下載 GUID 各自保存瀏覽器原檔、複本路徑、SHA-256 與位元組數。兩份相同的 PNG 可有相同 SHA-256，仍需兩筆分開的事件和路徑。
5. 離開碼 0 代表指定範圍通過，1 代表稽核拒收，2 代表工具、基準建立或取證執行錯誤。只在已隔離的本機取證環境且 Chromium 卡在 `Page.enable` 時，可在命令末加 `--in-process-gpu --no-sandbox`，本輪兩版使用這組參數。實體手機仍需另留機型、系統、瀏覽器、觸控、可見畫面、下載檔名和 SHA-256。

## 回歸測試

```powershell
$qa = './new_files/release-qa'
$env:CAPY_QA_BROWSER_FIXTURES = (Resolve-Path './evidence').Path
$env:CAPY_QA_ACTUAL_RECEIPT = (Resolve-Path './evidence/docs-browser/receipt.json').Path
$env:CAPY_QA_ACTUAL_REFERENCE = (Resolve-Path './evidence/docs-browser/reference.json').Path
node --test "$qa/intake.test.mjs" "$qa/roundtrip.test.mjs"
```

換用 `dist-browser` 再測另一版的真實 PNG 換包。照前述取證方式建立自己的 `docs-component`、`dist-component`、`docs-browser`、`dist-browser` 也可重跑。選填 `CAPY_QA_ROUNDTRIP_FIXTURES` 可指定初審保存的 `pv14-13/evidence/C`，讓缺件案例沿用原版資料。合成 GLB 只供容器與離線測試。
