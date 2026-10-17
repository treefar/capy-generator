// 種子與稀有度回歸測試：node --test tests/
import test from 'node:test'
import assert from 'node:assert/strict'
import { metaFromSeed, paramsFromSeed } from '../src/capyParams.js'

test('同 seed 結果相同', () => {
  for (const s of [0, 1, 42, 123456789, 4294967295]) {
    assert.deepEqual(paramsFromSeed(s), paramsFromSeed(s))
    assert.deepEqual(metaFromSeed(s), metaFromSeed(s))
  }
})

test('稀有度只出現 R／SR／AR，且編號在 1..9999', () => {
  const seen = new Set()
  for (let s = 0; s < 3000; s++) {
    const m = metaFromSeed(s * 7919)
    assert.ok(['R', 'SR', 'AR'].includes(m.rarity))
    assert.ok(m.no >= 1 && m.no <= 9999)
    seen.add(m.rarity)
  }
  assert.equal(seen.size, 3)
})

test('稀有度分佈大致為 70/25/5', () => {
  const c = { R: 0, SR: 0, AR: 0 }
  const N = 20000
  for (let s = 0; s < N; s++) c[metaFromSeed(s).rarity]++
  assert.ok(Math.abs(c.R / N - 0.7) < 0.03)
  assert.ok(Math.abs(c.SR / N - 0.25) < 0.03)
  assert.ok(Math.abs(c.AR / N - 0.05) < 0.02)
})
