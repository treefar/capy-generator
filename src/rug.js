// 種子決定的編織地墊 + 周邊草叢小花
import * as THREE from 'three'
import { toonMat } from './toon.js'
import { mulberry32, pick, range } from './rng.js'

const PALETTES = [
  ['#e8b04a', '#d97b4a', '#f2d8a8', '#a8552e'],
  ['#7fb7a3', '#5e8d7b', '#d8e8d0', '#3f6b5a'],
  ['#e89a9a', '#c96a6a', '#f5d8c8', '#8a4a4a'],
  ['#8fa8c9', '#5e7a9a', '#d8e0ec', '#41597a'],
  ['#c9a84e', '#8a743a', '#ece0b8', '#6b5a2e'],
  ['#b78fc9', '#8a5e9a', '#e4d8ec', '#5e4173'],
]

export function buildRug(seed, radius = 2.6) {
  const rng = mulberry32(seed ^ 0x5EED)
  const pal = pick(rng, PALETTES)
  const g = new THREE.Group()
  const rings = 3 + Math.floor(rng() * 2)
  for (let i = 0; i < rings; i++) {
    const r = radius * (1 - i * (0.82 / rings))
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r, 0.02 + i * 0.012, 40),
      toonMat(pal[i % pal.length]),
    )
    m.position.y = 0.01 + i * 0.006
    m.receiveShadow = true
    g.add(m)
  }
  // 草叢
  const grassMat = toonMat('#86a860')
  for (let i = 0; i < 9; i++) {
    const a = rng() * Math.PI * 2
    const dist = range(rng, radius + 1.2, radius + 5.5)
    const tuft = new THREE.Group()
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.05, range(rng, 0.22, 0.42), 5), grassMat)
      blade.position.set((b - 1) * 0.07, 0.12, (rng() - 0.5) * 0.06)
      blade.rotation.z = (b - 1) * 0.28
      tuft.add(blade)
    }
    tuft.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist)
    g.add(tuft)
  }
  // 小花
  for (let i = 0; i < 5; i++) {
    const a = rng() * Math.PI * 2
    const dist = range(rng, radius + 1.6, radius + 6)
    const f = new THREE.Group()
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.3, 5), toonMat('#6a8a4e'))
    stem.position.y = 0.15
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), toonMat(pick(rng, ['#f2d24e', '#e89a9a', '#fbf2da'])))
    head.position.y = 0.33
    const petals = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.035, 6, 8), toonMat('#fbfaf4'))
    petals.rotation.x = Math.PI / 2
    petals.position.y = 0.32
    f.add(stem, head, petals)
    f.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist)
    g.add(f)
  }
  return g
}
