// 水豚參數：預設值與 seed 隨機生成
import { COATS, EYE_COLORS } from './coats.js'
import { mulberry32, hashInt, weighted, pick, range } from './rng.js'

export function defaultParams(seed = 0) {
  const c = COATS[0]
  return {
    seed,
    shape: { headRatio: 0.5, chubby: 0.55, bodyLen: 0.5, legLen: 0.4, earSize: 0.5, snoutLen: 0.5, fuzz: true },
    coat: {
      presetId: c.id, base: c.base, belly: c.belly, pattern: c.pattern,
      patternType: c.patternType, patternAmt: c.patternAmt, patternScale: c.patternScale, bellyAmt: c.bellyAmt,
    },
    eyes: { color: c.eye, hetero: false, color2: '#4a7a99', pupil: 0.6, lid: 0.35 },
    pose: 'stand',
    accessory: 'none',
  }
}

// 稀有度只由 seed 決定（與 rng 消耗順序無關），收藏編號同理
export function metaFromSeed(seed) {
  const r = hashInt(seed, 101) % 100
  const rarity = r < 70 ? 'R' : r < 95 ? 'SR' : 'AR'
  const no = (hashInt(seed, 202) % 9999) + 1
  return { rarity, no }
}

export function paramsFromSeed(seed) {
  const rng = mulberry32(seed)
  const { rarity } = metaFromSeed(seed)
  const pool = COATS.filter(c => c.tier === rarity)
  const coat = pick(rng, pool)

  const p = defaultParams(seed)
  p.shape.headRatio = range(rng, 0.28, 0.78)
  p.shape.chubby = range(rng, 0.3, 0.85)
  p.shape.bodyLen = range(rng, 0.25, 0.8)
  p.shape.legLen = range(rng, 0.2, 0.7)
  p.shape.earSize = range(rng, 0.25, 0.8)
  p.shape.snoutLen = range(rng, 0.25, 0.8)

  p.coat.presetId = coat.id
  p.coat.base = coat.base
  p.coat.belly = coat.belly
  p.coat.pattern = coat.pattern
  p.coat.patternType = coat.patternType
  p.coat.patternAmt = Math.max(0, Math.min(1, coat.patternAmt + range(rng, -0.15, 0.15)))
  p.coat.patternScale = Math.max(0.1, Math.min(1, coat.patternScale + range(rng, -0.2, 0.2)))
  p.coat.bellyAmt = Math.max(0, Math.min(1, coat.bellyAmt + range(rng, -0.15, 0.15)))

  p.eyes.color = rng() < 0.75 ? coat.eye : pick(rng, EYE_COLORS)
  p.eyes.hetero = rng() < 0.06
  p.eyes.color2 = pick(rng, EYE_COLORS)
  p.eyes.pupil = range(rng, 0.35, 0.85)
  p.eyes.lid = range(rng, 0.1, 0.65)

  p.pose = weighted(rng, [
    ['stand', 26], ['loaf', 20], ['sit', 16], ['sprawl', 8],
    ['stretch', 8], ['biped', 5], ['onsen', 9], ['belly', 8],
  ])
  p.accessory = weighted(rng, [['none', 62], ['mikan', 16], ['yuzu', 7], ['bird', 15]])
  return p
}
