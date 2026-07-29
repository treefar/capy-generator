// 介面文字：繁體中文（主）／English
const STRINGS = {
  subtitle: { zh: '水豚生成器 · 捏一隻療癒的程序化水豚', en: 'Procedural capybara maker · knead your own capy' },
  bgm: { zh: '♪ BGM', en: '♪ BGM' },
  w_sunny: { zh: '☀️ 晴天', en: '☀️ Sunny' },
  w_cloudy: { zh: '☁️ 陰天', en: '☁️ Cloudy' },
  w_storm: { zh: '⛈️ 打雷', en: '⛈️ Storm' },
  w_rain: { zh: '🌧️ 下雨', en: '🌧️ Rain' },
  random: { zh: '🍊 隨機遇見水豚', en: '🍊 Meet a Random Capy' },
  glb: { zh: '帶走 GLB', en: 'Take GLB' },
  card: { zh: '留影 PNG', en: 'Photo PNG' },
  motion: { zh: '🐾 Motion 模式（實驗性）', en: '🐾 Motion Mode (beta)' },
  p_shape: { zh: '體型', en: 'Body' },
  pose: { zh: '姿勢', en: 'Pose' },
  fuzz: { zh: '絨毛感', en: 'Fuzzy Outline' },
  p_coat: { zh: '毛色與眼睛', en: 'Coat & Eyes' },
  custom: { zh: '自訂毛色', en: 'Custom Coat' },
  c_base: { zh: '底色', en: 'Base' },
  c_pattern: { zh: '花紋', en: 'Pattern' },
  c_belly: { zh: '肚色', en: 'Belly' },
  patternType: { zh: '花紋類型', en: 'Pattern Type' },
  eyes: { zh: '眼睛', en: 'Eyes' },
  e_color: { zh: '眼色', en: 'Color' },
  hetero: { zh: '異瞳', en: 'Heterochromia' },
  e_color2: { zh: '右眼', en: 'Right Eye' },
  p_acc: { zh: '頭頂配件', en: 'Head Accessory' },
  p_toys: { zh: '玩具', en: 'Toys' },
  clearToys: { zh: '清空玩具', en: 'Clear Toys' },
  toyHint: { zh: '拖曳玩具可以抓起來丟出去', en: 'Drag toys to grab and throw them' },
  cardTheme: { zh: '換一個卡面', en: 'Next Theme' },
  cardSave: { zh: '下載 PNG', en: 'Download PNG' },
  close: { zh: '關閉', en: 'Close' },
  motionMove: { zh: 'WASD／方向鍵移動 · Esc 離開', en: 'WASD / Arrows · Esc to exit' },
  actJump: { zh: 'Space 跳躍', en: 'Space Jump' },
  actNod: { zh: '1 點頭', en: '1 Nod' },
  actSpin: { zh: '2 轉圈', en: '2 Spin' },
  actRoll: { zh: '3 翻滾', en: '3 Roll' },
  metaNo: { zh: '第 {n} 隻 / 9999', en: 'No. {n} / 9999' },
}

let lang = 'zh'
const listeners = []

export function currentLang() { return lang }
export function t(key) { return STRINGS[key]?.[lang] ?? key }
export function tn(obj) { return obj?.[lang] ?? obj?.zh ?? '' }

export function setLang(next) {
  lang = next
  document.documentElement.lang = next === 'zh' ? 'zh-Hant' : 'en'
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n
    if (STRINGS[key]) el.textContent = t(key)
  })
  listeners.forEach(fn => fn(next))
}

// 語言切換時需要重繪動態按鈕（姿勢/毛色名稱等）
export function onLangChange(fn) { listeners.push(fn) }
