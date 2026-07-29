# Capy Generator 水豚生成器

一個可以捏體型、換毛色、玩玩具、切換天氣、泡溫泉並生成收藏卡片的**程序化 3D 水豚工具**。
用 Three.js 在瀏覽器裡跑，無後端、免登入，所有狀態只存在你的裝置上。

> 靈感來自開源專案 [Meow Generator](https://github.com/ringhyacinth/Meow-Generator)（Simon_阿文 × 海辛）。
> 本專案為致敬之作：功能與介面概念相近，但程式碼全部從零自行實作，主角換成療癒天花板——水豚。

## 主要功能

- **SDF 程序化水豚**：Surface Nets 網格化，滑桿即時調整頭身比、圓潤度、體長、腿長、耳朵、吻部
- **11 種毛色預設**＋自訂底色/花紋/肚色、6 種花紋類型（背部漸層、斑點、細紋、白襪、星斑…）
- **眼睛系統**：眼色、異瞳、瞳孔大小、厭世眼皮
- **8 種姿勢**:站立、麵包趴、坐姿、攤平側躺、伸懶腰、雙足直立、**泡溫泉**（含木桶與蒸氣）、仰躺翻肚
- **頭頂配件**：蜜柑、柚子、小鳥
- **Seed 系統**：每隻水豚由種子決定，同 seed 完整重現；穩定收藏編號（第 N 隻 / 9999）與 R / SR / AR 稀有度
- **收藏卡 PNG**：一鍵留影，卡面主題（圓點/格紋/彩紙/波紋）取色自水豚配色
- **GLB 匯出**:把水豚帶去 Blender / Unity
- **物理玩具**：蜜柑、柚子、小鴨、西瓜、牧草球，可抓取投擲（cannon-es）
- **天氣**：晴、陰、打雷（含閃電雷聲）、下雨；在下雨時連點「下雨」觸發彩蛋**蜜柑雨**
- **Motion 模式（實驗性）**：WASD 走動、Space 跳躍、動作快捷鍵，會把玩具推開
- **互動**：拖動光照球改變光向、捏水豚臉頰（會眯眼＋啾啾叫）、待機呼吸與眨眼
- **生成式 BGM**：WebAudio 合成的五聲音階溫泉風環境音
- 介面：繁體中文 / English

## 本地執行

需要 Node.js 20+。

```bash
npm install
npm run dev
```

開啟 http://localhost:5799。

生產建置（輸出到 `docs/`，自動補 `.nojekyll`，供 GitHub Pages 使用）：

```bash
npm run build
npm run preview
```

更新線上版（https://treefar.github.io/capy-generator/）：

```bash
npm run build
git add -A
git commit -m "更新"
git push
```

## 操作方式

| 操作 | 效果 |
|------|------|
| 左鍵拖動 | 旋轉鏡頭 |
| 滾輪 | 縮放 |
| 右鍵拖動 | 平移 |
| 拖動水豚身體 | 捏捏（軟體變形） |
| 拖動玩具 | 抓取與投擲 |
| 拖動光照球 | 調整光照方向 |
| Motion 模式 | WASD／方向鍵移動、Space 跳躍、1 點頭、2 轉圈、3 翻滾、Esc 離開 |

## 專案結構

```
src/sdf.js          SDF 基元 + Surface Nets 網格化
src/capyBuilder.js  水豚組裝、毛色頂點著色、姿勢、臉部 ray-march 貼合
src/coats.js        毛色 / 姿勢 / 配件 / 玩具資料定義
src/capyParams.js   seed → 參數、稀有度與收藏編號
src/toon.js         三渲二材質與描邊（反向殼）
src/rug.js          種子地墊與場景小物
src/weather.js      天氣、雨、閃電、蜜柑雨
src/toys.js         cannon-es 玩具物理與抓取
src/shareCard.js    收藏卡離屏渲染與 2D 合成
src/exportGlb.js    GLB 匯出
src/motion.js       Motion 模式（程序化搖擺步態）
src/bgm.js          WebAudio 生成式 BGM 與音效
src/i18n.js         繁中 / 英文介面文案
src/main.js         場景與 UI 總指揮
```

## 授權

個人趣味 / 教學用非商業專案。程式碼可自由學習與修改；如需商業使用請先告知作者。
向 Meow Generator 的兩位原作者致意。
