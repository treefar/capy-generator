// 天氣系統：晴 / 陰 / 打雷 / 下雨 + 彩蛋蜜柑雨
import * as THREE from 'three'
import { toonMat } from './toon.js'

const PRESETS = {
  sunny:  { sky: '#dff0f5', hemi: 0.75, dir: 1.35, dirColor: '#fff2dc', clouds: 0.35, cloudColor: '#ffffff', rain: false, storm: false },
  cloudy: { sky: '#c3cdd2', hemi: 0.6,  dir: 0.6,  dirColor: '#e8ecf0', clouds: 0.9,  cloudColor: '#e6eaee', rain: false, storm: false },
  storm:  { sky: '#5c6672', hemi: 0.35, dir: 0.35, dirColor: '#cdd6e2', clouds: 1.0,  cloudColor: '#8d97a3', rain: true,  storm: true },
  rain:   { sky: '#9fb0bc', hemi: 0.5,  dir: 0.45, dirColor: '#dce6ee', clouds: 0.95, cloudColor: '#c2ccd4', rain: true,  storm: false },
}

export class Weather {
  constructor(scene, hemi, dir) {
    this.scene = scene
    this.hemi = hemi
    this.dir = dir
    this.mode = 'sunny'
    this.mikanRain = false
    this.onSpawnFruit = null // main 注入：() => void
    this._mikanTimer = 0
    this._flashTimer = this._nextFlash()
    this._flash = 0
    this.skyColor = new THREE.Color(PRESETS.sunny.sky)
    this.targetSky = this.skyColor.clone()
    scene.background = this.skyColor

    // 雲：數個白球群，繞場景緩慢漂移
    this.clouds = new THREE.Group()
    this.cloudMats = []
    for (let i = 0; i < 7; i++) {
      const cluster = new THREE.Group()
      const mat = toonMat('#ffffff', { transparent: true, opacity: 0.92 })
      this.cloudMats.push(mat)
      const n = 3 + (i % 3)
      for (let b = 0; b < n; b++) {
        const r = 0.55 + ((i * 7 + b * 13) % 10) / 14
        const s = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat)
        s.position.set(b * 0.75 - n * 0.35, (b % 2) * 0.3, ((b * 37) % 10) / 18)
        cluster.add(s)
      }
      const a = (i / 7) * Math.PI * 2
      const dist = 9 + (i % 3) * 2.4
      cluster.position.set(Math.cos(a) * dist, 4.6 + (i % 4) * 1.1, Math.sin(a) * dist)
      this.clouds.add(cluster)
    }
    scene.add(this.clouds)

    // 雨：線段粒子
    const RAIN_N = 420
    this.rainN = RAIN_N
    const pos = new Float32Array(RAIN_N * 6)
    for (let i = 0; i < RAIN_N; i++) this._resetDrop(pos, i, true)
    this.rainGeo = new THREE.BufferGeometry()
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    this.rainMesh = new THREE.LineSegments(
      this.rainGeo,
      new THREE.LineBasicMaterial({ color: '#b7c9d8', transparent: true, opacity: 0.55 }),
    )
    this.rainMesh.visible = false
    scene.add(this.rainMesh)

    this._targets = { ...PRESETS.sunny }
    this.set('sunny')
  }

  _resetDrop(pos, i, randomY = false) {
    const a = Math.random() * Math.PI * 2
    const r = Math.sqrt(Math.random()) * 11
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    const y = randomY ? Math.random() * 9 : 8 + Math.random() * 2
    pos[i * 6] = x; pos[i * 6 + 1] = y; pos[i * 6 + 2] = z
    pos[i * 6 + 3] = x; pos[i * 6 + 4] = y - 0.38; pos[i * 6 + 5] = z
  }

  set(mode) {
    this.mode = mode
    if (mode !== 'rain') this.mikanRain = false
    const p = PRESETS[mode]
    this._targets = { ...p }
    this.targetSky.set(p.sky)
  }

  toggleMikanRain() {
    this.mikanRain = !this.mikanRain
    return this.mikanRain
  }

  _nextFlash() { return 2.5 + Math.random() * 4.5 }

  tick(dt) {
    const p = this._targets
    // 平滑過渡
    const k = Math.min(1, dt * 2.2)
    this.skyColor.lerp(this.targetSky, k)
    this.hemi.intensity += (p.hemi - this.hemi.intensity) * k
    this.dir.intensity += (p.dir + this._flash * 2.6 - this.dir.intensity) * Math.min(1, dt * 6)
    this.dir.color.lerp(new THREE.Color(p.dirColor), k)
    for (const m of this.cloudMats) {
      m.opacity += (p.clouds * 0.92 - m.opacity) * k
      m.color.lerp(new THREE.Color(p.cloudColor), k)
    }
    this.clouds.rotation.y += dt * 0.015
    this.clouds.visible = true

    // 雨
    this.rainMesh.visible = p.rain
    if (p.rain) {
      const pos = this.rainGeo.getAttribute('position')
      const arr = pos.array
      const fall = dt * 11
      for (let i = 0; i < this.rainN; i++) {
        arr[i * 6 + 1] -= fall
        arr[i * 6 + 4] -= fall
        if (arr[i * 6 + 1] < 0) this._resetDrop(arr, i)
      }
      pos.needsUpdate = true
    }

    // 閃電
    if (p.storm) {
      this._flashTimer -= dt
      if (this._flashTimer <= 0) {
        this._flash = 1
        this._flashTimer = this._nextFlash()
        this.onThunder?.()
      }
    }
    if (this._flash > 0) {
      this._flash = Math.max(0, this._flash - dt * 3.2)
      const boost = this._flash * 0.5
      this.skyColor.lerp(new THREE.Color('#ffffff'), boost * 0.4)
    }

    // 蜜柑雨
    if (this.mikanRain && this.mode === 'rain') {
      this._mikanTimer -= dt
      if (this._mikanTimer <= 0) {
        this._mikanTimer = 0.45
        this.onSpawnFruit?.()
      }
    }
  }
}
