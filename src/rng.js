// 種子隨機數：mulberry32，同 seed 保證重現同一隻水豚
export function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// 整數雜湊（用於稀有度、編號等與 rng 序列無關的穩定推導）
export function hashInt(seed, salt = 0) {
  let h = (seed ^ salt ^ 0x9E3779B9) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
  return (h ^ (h >>> 16)) >>> 0
}

export function randomSeed() {
  return (Math.random() * 0xFFFFFFFF) >>> 0
}

export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)]
export const range = (rng, min, max) => min + rng() * (max - min)

// 加權挑選：items = [[value, weight], ...]
export function weighted(rng, items) {
  const total = items.reduce((s, it) => s + it[1], 0)
  let r = rng() * total
  for (const [v, w] of items) { r -= w; if (r <= 0) return v }
  return items[items.length - 1][0]
}
