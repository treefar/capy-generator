// 毛色預設、眼睛、姿勢、配件、玩具與滑桿定義（單一資料來源）

export const COATS = [
  { id: 'standard', name: { zh: '標準棕', en: 'Classic Brown' }, base: '#a97c50', belly: '#dcbe92', pattern: '#7d5636', patternType: 'dorsal', patternAmt: 0.65, patternScale: 0.5, bellyAmt: 0.6, eye: '#2e2019', tier: 'R' },
  { id: 'golden',   name: { zh: '黃金', en: 'Golden' },          base: '#d9a441', belly: '#f0d9a0', pattern: '#b3822a', patternType: 'dorsal', patternAmt: 0.5,  patternScale: 0.5, bellyAmt: 0.55, eye: '#8a5a2e', tier: 'R' },
  { id: 'cocoa',    name: { zh: '深可可', en: 'Dark Cocoa' },    base: '#7c5a3e', belly: '#a87f5e', pattern: '#5c4030', patternType: 'dorsal', patternAmt: 0.65, patternScale: 0.5, bellyAmt: 0.55, eye: '#2e2019', tier: 'R' },
  { id: 'cream',    name: { zh: '奶油', en: 'Cream' },           base: '#e6d3ae', belly: '#f6ecd4', pattern: '#d3b989', patternType: 'dorsal', patternAmt: 0.35, patternScale: 0.5, bellyAmt: 0.6, eye: '#8a5a2e', tier: 'R' },
  { id: 'gray',     name: { zh: '灰岩', en: 'Stone Gray' },      base: '#9a958c', belly: '#c4c0b6', pattern: '#75706a', patternType: 'dorsal', patternAmt: 0.55, patternScale: 0.5, bellyAmt: 0.55, eye: '#2e2019', tier: 'R' },
  { id: 'white',    name: { zh: '白水豚', en: 'Albino' },        base: '#f2efe8', belly: '#fbf9f4', pattern: '#e3dccf', patternType: 'none',   patternAmt: 0.3,  patternScale: 0.5, bellyAmt: 0.5, eye: '#b0483f', tier: 'SR' },
  { id: 'matcha',   name: { zh: '抹茶', en: 'Matcha' },          base: '#a8bd82', belly: '#e3e9c9', pattern: '#7f9a58', patternType: 'dorsal', patternAmt: 0.6,  patternScale: 0.5, bellyAmt: 0.6, eye: '#6e7a4a', tier: 'SR' },
  { id: 'sakura',   name: { zh: '櫻花', en: 'Sakura' },          base: '#f2c4cd', belly: '#fbe9ed', pattern: '#e298a8', patternType: 'spots',  patternAmt: 0.5,  patternScale: 0.45, bellyAmt: 0.6, eye: '#b0483f', tier: 'SR' },
  { id: 'mochi',    name: { zh: '麻糬', en: 'Mochi' },           base: '#f2ead8', belly: '#faf6ea', pattern: '#b07d4e', patternType: 'spots',  patternAmt: 0.75, patternScale: 0.35, bellyAmt: 0.5, eye: '#2e2019', tier: 'SR' },
  { id: 'sunset',   name: { zh: '夕燒', en: 'Sunset' },          base: '#e8945e', belly: '#f9dca6', pattern: '#c25f86', patternType: 'dorsal', patternAmt: 0.85, patternScale: 0.5, bellyAmt: 0.65, eye: '#c9982e', tier: 'AR' },
  { id: 'starry',   name: { zh: '星空', en: 'Starry Night' },    base: '#3a4668', belly: '#5a668e', pattern: '#f2e6b8', patternType: 'stars',  patternAmt: 0.85, patternScale: 0.55, bellyAmt: 0.45, eye: '#c9982e', tier: 'AR' },
]

export const PATTERN_TYPES = [
  { id: 'none',    name: { zh: '無', en: 'None' } },
  { id: 'dorsal',  name: { zh: '背部漸層', en: 'Dorsal Fade' } },
  { id: 'spots',   name: { zh: '斑點', en: 'Spots' } },
  { id: 'brindle', name: { zh: '細紋', en: 'Brindle' } },
  { id: 'socks',   name: { zh: '白襪', en: 'Socks' } },
  { id: 'stars',   name: { zh: '星斑', en: 'Stars' } },
]

export const EYE_COLORS = ['#2e2019', '#8a5a2e', '#b0483f', '#4a7a99', '#6e7a4a', '#c9982e']

export const POSES = [
  { id: 'stand',   name: { zh: '站立', en: 'Stand' } },
  { id: 'loaf',    name: { zh: '麵包趴', en: 'Capy Loaf' } },
  { id: 'sit',     name: { zh: '坐姿', en: 'Sit' } },
  { id: 'sprawl',  name: { zh: '攤平側躺', en: 'Sprawl' } },
  { id: 'stretch', name: { zh: '伸懶腰', en: 'Stretch' } },
  { id: 'biped',   name: { zh: '雙足直立', en: 'Biped' } },
  { id: 'onsen',   name: { zh: '泡溫泉', en: 'Onsen' } },
  { id: 'belly',   name: { zh: '仰躺翻肚', en: 'Belly Up' } },
]

export const ACCESSORIES = [
  { id: 'none',  name: { zh: '無', en: 'None' } },
  { id: 'mikan', name: { zh: '🍊 蜜柑', en: '🍊 Mikan' } },
  { id: 'yuzu',  name: { zh: '🍋 柚子', en: '🍋 Yuzu' } },
  { id: 'bird',  name: { zh: '🐤 小鳥', en: '🐤 Birdie' } },
]

export const TOYS = [
  { id: 'mikan', name: { zh: '🍊 蜜柑', en: '🍊 Mikan' } },
  { id: 'yuzu',  name: { zh: '🍋 柚子', en: '🍋 Yuzu' } },
  { id: 'duck',  name: { zh: '🦆 小鴨', en: '🦆 Duck' } },
  { id: 'melon', name: { zh: '🍉 西瓜', en: '🍉 Melon' } },
  { id: 'hay',   name: { zh: '🌾 牧草球', en: '🌾 Hay Ball' } },
]

// 滑桿定義（值一律 0..1，builder 內部換算實際範圍）
export const SHAPE_SLIDERS = [
  { id: 'headRatio', name: { zh: '頭身比', en: 'Head Ratio' },  def: 0.5 },
  { id: 'chubby',    name: { zh: '圓潤度', en: 'Chubbiness' }, def: 0.55 },
  { id: 'bodyLen',   name: { zh: '體長', en: 'Body Length' },  def: 0.5 },
  { id: 'legLen',    name: { zh: '腿長', en: 'Leg Length' },   def: 0.4 },
  { id: 'earSize',   name: { zh: '耳朵大小', en: 'Ear Size' }, def: 0.5 },
  { id: 'snoutLen',  name: { zh: '吻部長度', en: 'Snout' },    def: 0.5 },
]

export const COAT_SLIDERS = [
  { id: 'patternAmt',   name: { zh: '花紋強度', en: 'Pattern Amt' },   def: 0.65 },
  { id: 'patternScale', name: { zh: '花紋密度', en: 'Pattern Scale' }, def: 0.5 },
  { id: 'bellyAmt',     name: { zh: '肚皮範圍', en: 'Belly Range' },   def: 0.6 },
]

export const EYE_SLIDERS = [
  { id: 'pupil', name: { zh: '瞳孔大小', en: 'Pupil Size' }, def: 0.6 },
  { id: 'lid',   name: { zh: '厭世眼皮', en: 'Chill Lids' }, def: 0.35 },
]

export const RARITY = {
  R:  { label: 'R',  pct: 70 },
  SR: { label: 'SR', pct: 25 },
  AR: { label: 'AR', pct: 5 },
}
