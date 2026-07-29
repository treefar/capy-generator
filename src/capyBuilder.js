// 水豚生成器核心：SDF 組裝 → Surface Nets 網格 → 頂點毛色 → 臉部/配件
import * as THREE from 'three'
import { sphere, ellipsoid, roundBox, capsule, rotated, smin, smax, surfaceNets } from './sdf.js'
import { toonMat, outlineMaterial, gradientMap } from './toon.js'

// ---------- 雜湊噪聲（毛色花紋用） ----------
function hash3i(x, y, z) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  n = n ^ (n >>> 16)
  return ((n >>> 0) % 100000) / 100000
}
const fade = t => t * t * (3 - 2 * t)
function valueNoise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z)
  const fx = fade(x - ix), fy = fade(y - iy), fz = fade(z - iz)
  let r = 0
  for (let c = 0; c < 8; c++) {
    const ox = c & 1, oy = (c >> 1) & 1, oz = (c >> 2) & 1
    const w = (ox ? fx : 1 - fx) * (oy ? fy : 1 - fy) * (oz ? fz : 1 - fz)
    r += w * hash3i(ix + ox, iy + oy, iz + oz)
  }
  return r
}

// ---------- 尺寸推導 ----------
function deriveDims(s) {
  const bodyR = 0.34 + s.chubby * 0.22
  const bz = 0.5 + s.bodyLen * 0.42
  const legLen = 0.16 + s.legLen * 0.42
  const legR = Math.min(0.17, Math.max(0.09, bodyR * 0.3))
  const bodyCY = legLen + bodyR * 0.85
  const H = bodyR * (0.75 + s.headRatio * 0.6)
  const snout = H * (0.42 + s.snoutLen * 0.55)
  const earR = H * (0.14 + s.earSize * 0.15)
  return { bodyR, bz, legLen, legR, bodyCY, H, snout, earR }
}

// ---------- 姿勢 ----------
// 回傳的 legs 皆為 {hip:[x,y,z], dir:[x,y,z], len, ra, rb}
function poseSpec(pose, d) {
  const spec = {
    legs: [], haunches: false, pawBumps: false, hideLegs: false,
    flattenY: null, headPitch: 0, headYAdj: 0, groupRot: [0, 0, 0],
    lidBias: 0, extras: null, bodyCY: d.bodyCY,
  }
  const q = new THREE.Quaternion()
  const localDown = () => {
    q.setFromEuler(new THREE.Euler(...spec.groupRot))
    return new THREE.Vector3(0, -1, 0).applyQuaternion(q.clone().invert()).toArray()
  }
  const hx = d.bodyR * 0.52
  const hipY = d.bodyCY - d.bodyR * 0.35
  const fz = d.bz * 0.62, rz = -d.bz * 0.62
  const stdLeg = (x, z, dir, len) => ({ hip: [x, hipY, z], dir, len, ra: d.legR * 1.15, rb: d.legR })

  switch (pose) {
    case 'loaf': {
      spec.bodyCY = d.bodyR * 0.76
      spec.hideLegs = true
      spec.pawBumps = true
      spec.flattenY = d.bodyR * 0.16
      spec.headPitch = 0.06
      spec.lidBias = 0.15
      break
    }
    case 'sit': {
      spec.groupRot = [-0.5, 0, 0]
      spec.haunches = true
      spec.headPitch = 0.3
      const down = localDown()
      // 前腿長度：讓前腳與大腿底同高（依旋轉幾何精算）
      const c = Math.cos(0.5), s = Math.sin(0.5)
      const len = c * (hipY - d.bodyCY + d.bodyR * 0.88) + s * (d.bz * 1.14) - d.legR
      spec.legs = [
        stdLeg(hx, fz, down, len),
        stdLeg(-hx, fz, down, len),
      ]
      break
    }
    case 'sprawl': {
      spec.groupRot = [0, 0.18, 1.45]
      spec.headPitch = -0.1
      spec.lidBias = 0.3
      const len = d.legLen * 0.8 + d.bodyR * 0.3
      spec.legs = [
        stdLeg(hx * 1.1, fz, [0.18, -1, 0.12], len),
        stdLeg(-hx * 1.1, fz, [-0.18, -1, 0.12], len),
        stdLeg(hx * 1.1, rz, [0.18, -1, -0.12], len),
        stdLeg(-hx * 1.1, rz, [-0.18, -1, -0.12], len),
      ]
      break
    }
    case 'stretch': {
      spec.groupRot = [0.42, 0, 0]
      spec.headPitch = -0.75
      spec.lidBias = 0.55
      const down = localDown()
      const rearLen = hipY + Math.sin(0.42) * (d.bz * 0.62 + d.bodyR * 0.3) - d.legR * 0.5
      spec.legs = [
        stdLeg(hx, fz, [0.05, -0.4, 0.92], d.legLen * 0.8 + d.bz * 0.4),
        stdLeg(-hx, fz, [-0.05, -0.4, 0.92], d.legLen * 0.8 + d.bz * 0.4),
        stdLeg(hx, rz, down, rearLen),
        stdLeg(-hx, rz, down, rearLen),
      ]
      break
    }
    case 'biped': {
      spec.groupRot = [-1.25, 0, 0]
      spec.haunches = true
      spec.headPitch = 0.85
      const down = localDown()
      spec.legs = [
        stdLeg(hx, rz, down, d.legLen * 1.1 + d.bodyR * 0.35),
        stdLeg(-hx, rz, down, d.legLen * 1.1 + d.bodyR * 0.35),
        stdLeg(hx * 0.9, fz, [0.1, -0.75, 0.66], d.legLen * 0.75),
        stdLeg(-hx * 0.9, fz, [-0.1, -0.75, 0.66], d.legLen * 0.75),
      ]
      break
    }
    case 'onsen': {
      spec.bodyCY = d.bodyR * 0.9
      spec.hideLegs = true
      spec.flattenY = d.bodyR * 0.12
      spec.lidBias = 0.5
      spec.extras = 'tub'
      break
    }
    case 'motion': {
      // Motion 模式：身體維持站立高度但不含腿，腿改用可擺動的獨立網格
      spec.hideLegs = true
      spec.noGroundShift = true
      spec.motionRig = true
      break
    }
    case 'belly': {
      // 群組繞 Z 翻 180°：SDF 內的「下」翻上去，腿與頭的方向都以翻轉後為準設計
      spec.groupRot = [0, 0, Math.PI]
      spec.bodyCY = d.bodyR * 0.95
      spec.headYAdj = -d.bodyR * 0.45
      spec.headPitch = 0.5
      spec.lidBias = 0.2
      const len = d.legLen * 0.5 + d.bodyR * 0.95
      spec.legs = [
        stdLeg(hx * 0.9, fz, [0.4, -1, 0.2], len),
        stdLeg(-hx * 0.9, fz, [-0.4, -1, 0.2], len),
        stdLeg(hx * 0.9, rz, [0.4, -1, -0.2], len),
        stdLeg(-hx * 0.9, rz, [-0.4, -1, -0.2], len),
      ]
      break
    }
    default: { // stand
      spec.legs = [
        stdLeg(hx, fz, [0, -1, 0.02], hipY),
        stdLeg(-hx, fz, [0, -1, 0.02], hipY),
        stdLeg(hx, rz, [0, -1, -0.02], hipY),
        stdLeg(-hx, rz, [0, -1, -0.02], hipY),
      ]
    }
  }
  return spec
}

// ---------- SDF 場 ----------
function buildField(d, spec) {
  const cy = spec.bodyCY
  const headC = {
    x: 0,
    y: cy + d.bodyR * 0.55 + d.H * 0.28 + spec.headYAdj,
    z: d.bz * 0.6 + d.bodyR * 0.5 + d.H * 0.5,
  }
  // 身體：Z 向膠囊 + 圓臀 + 胸 + 脖子
  const bodyMain = capsule(0, cy, -d.bz * 0.66, 0, cy, d.bz * 0.6, d.bodyR * 0.96, d.bodyR)
  const rump = sphere(0, cy + d.bodyR * 0.02, -d.bz * 0.66, d.bodyR * 0.96)
  const chest = sphere(0, cy - d.bodyR * 0.04, d.bz * 0.5, d.bodyR * 0.88)
  const neck = capsule(
    0, cy + d.bodyR * 0.3, d.bz * 0.5,
    0, headC.y - d.H * 0.15, headC.z - d.H * 0.3,
    Math.min(d.bodyR * 0.6, d.H * 0.62), Math.min(d.bodyR * 0.52, d.H * 0.55),
  )

  // 頭（自己的組裝，最後以 headPitch 旋轉）
  const H = d.H
  const skull = roundBox(headC.x, headC.y, headC.z, H * 0.4, H * 0.34, H * 0.38, H * 0.24)
  const snC = {
    y: headC.y - H * 0.14,
    z: headC.z + H * 0.44 + d.snout * 0.4,
  }
  const snoutPrim = rotated(
    roundBox(0, snC.y, snC.z, H * 0.34, H * 0.28, d.snout * 0.55, H * 0.18),
    0, snC.y, snC.z, 0.1, 0, 0,
  )
  const cheekL = sphere(H * 0.42, headC.y - H * 0.16, headC.z + H * 0.16, H * 0.26)
  const cheekR = sphere(-H * 0.42, headC.y - H * 0.16, headC.z + H * 0.16, H * 0.26)
  const earDef = [
    { x: H * 0.44, y: headC.y + H * 0.6, z: headC.z - H * 0.06 },
    { x: -H * 0.44, y: headC.y + H * 0.6, z: headC.z - H * 0.06 },
  ]
  const earL = ellipsoid(earDef[0].x, earDef[0].y, earDef[0].z, d.earR, d.earR * 0.9, d.earR * 0.62)
  const earR2 = ellipsoid(earDef[1].x, earDef[1].y, earDef[1].z, d.earR, d.earR * 0.9, d.earR * 0.62)

  const headFnUnpitched = (x, y, z) => {
    let h = skull(x, y, z)
    h = smin(h, snoutPrim(x, y, z), H * 0.16)
    h = smin(h, cheekL(x, y, z), H * 0.18)
    h = smin(h, cheekR(x, y, z), H * 0.18)
    h = smin(h, earL(x, y, z), d.earR * 0.4)
    h = smin(h, earR2(x, y, z), d.earR * 0.4)
    return h
  }
  let headFn = headFnUnpitched
  if (spec.headPitch) headFn = rotated(headFnUnpitched, 0, headC.y, headC.z, spec.headPitch, 0, 0)

  // 腿
  const legFns = spec.hideLegs ? [] : spec.legs.map(l => {
    const dir = new THREE.Vector3(...l.dir).normalize()
    return capsule(
      l.hip[0], l.hip[1], l.hip[2],
      l.hip[0] + dir.x * l.len, l.hip[1] + dir.y * l.len, l.hip[2] + dir.z * l.len,
      l.ra, l.rb,
    )
  })

  // 坐姿大腿 / 麵包前爪
  const extraFns = []
  if (spec.haunches) {
    extraFns.push(sphere(d.bodyR * 0.58, cy - d.bodyR * 0.28, -d.bz * 0.52, d.bodyR * 0.6))
    extraFns.push(sphere(-d.bodyR * 0.58, cy - d.bodyR * 0.28, -d.bz * 0.52, d.bodyR * 0.6))
  }
  if (spec.pawBumps) {
    extraFns.push(sphere(d.bodyR * 0.38, d.legR * 0.5, d.bz * 0.62 + d.bodyR * 0.28, d.legR * 0.85))
    extraFns.push(sphere(-d.bodyR * 0.38, d.legR * 0.5, d.bz * 0.62 + d.bodyR * 0.28, d.legR * 0.85))
  }

  const kNeck = d.bodyR * 0.3
  const kLeg = d.legR * 0.9
  const field = (x, y, z) => {
    let b = bodyMain(x, y, z)
    b = smin(b, rump(x, y, z), d.bodyR * 0.25)
    b = smin(b, chest(x, y, z), d.bodyR * 0.25)
    b = smin(b, neck(x, y, z), d.bodyR * 0.3)
    let dd = smin(b, headFn(x, y, z), kNeck)
    for (const lf of legFns) dd = smin(dd, lf(x, y, z), kLeg)
    for (const ef of extraFns) dd = smin(dd, ef(x, y, z), d.bodyR * 0.35)
    if (spec.flattenY !== null) dd = smax(dd, spec.flattenY - y, 0.1)
    return dd
  }

  // 毛色與臉部需要的標記（耳朵中心先跟著 headPitch 轉）
  const pv = new THREE.Vector3()
  const pitchAround = (p) => {
    pv.set(p.x, p.y, p.z).sub(new THREE.Vector3(0, headC.y, headC.z))
    pv.applyEuler(new THREE.Euler(spec.headPitch, 0, 0))
    return pv.clone().add(new THREE.Vector3(0, headC.y, headC.z))
  }
  const marks = {
    headC, snoutTipZ: snC.z + d.snout * 0.62, snoutTopY: snC.y + H * 0.3,
    ears: earDef.map(e => pitchAround(e)),
    cy,
    headFn: headFnUnpitched, // 臉部特徵以 ray-march 貼表面用（未套 headPitch）
  }
  return { field, marks }
}

// ---------- 毛色 ----------
function makeColorFn(params, d, marks) {
  const c = params.coat
  const lin = hex => new THREE.Color(hex).convertSRGBToLinear()
  const base = lin(c.base), belly = lin(c.belly), pat = lin(c.pattern)
  const sockCol = lin('#f3eee2')
  const noseTint = lin('#6b4a33')
  const cy = marks.cy
  const { patternAmt: amt, patternScale: scale, bellyAmt } = c
  const type = c.patternType
  const tmp = new THREE.Color()

  return (x, y, z, nx, ny, nz, out) => {
    tmp.copy(base)
    // 肚皮（下方 + 法線朝下）
    const bv = ((cy - y) / d.bodyR) * 0.5 + Math.max(0, -ny) * 0.6
    const bMix = smoothstepJ(1.15 - bellyAmt * 0.85, 1.5 - bellyAmt * 0.85, bv)
    tmp.lerp(belly, bMix)
    // 吻部區域抑制花紋（臉不要花）
    const isMuzzle = z > marks.snoutTipZ - d.H * 0.7 && y < marks.snoutTopY + d.H * 0.25
    const patGate = isMuzzle ? 0.12 : 1

    // 花紋
    if (type === 'dorsal') {
      const dv = ((y - cy) / d.bodyR) * 0.55 + Math.max(0, ny) * 0.45
      let m = smoothstepJ(0.78, 1.38, dv) * amt * 0.8
      m *= 0.92 + 0.16 * valueNoise3(x * 1.8, y * 1.8, z * 1.8)
      tmp.lerp(pat, Math.min(1, m))
    } else if (type === 'spots') {
      const s = 2.2 + scale * 5
      const n = valueNoise3(x * s + 7, y * s, z * s)
      const cut = 0.66 - amt * 0.14
      const m = smoothstepJ(cut, cut + 0.08, n) * (1 - bMix * 0.85) * patGate
      tmp.lerp(pat, m * 0.95)
    } else if (type === 'brindle') {
      const f = 8 + scale * 14
      const n = valueNoise3(x * 2.5, y * 2.5, z * 2.5)
      const band = Math.sin(y * f + z * f * 0.35 + n * 4) * 0.5 + 0.5
      const m = smoothstepJ(0.6, 0.74, band) * amt * (1 - bMix * 0.7) * patGate
      tmp.lerp(pat, m)
    } else if (type === 'socks') {
      const h = d.legR * 1.2 + (d.legLen + d.bodyR) * 0.42 * amt
      if (y < h) tmp.lerp(sockCol, smoothstepJ(h, h - 0.12, y) * 0.95)
      // 鼻頭白斑
      if (z > marks.snoutTipZ - d.H * 0.35 && y < marks.snoutTopY + d.H * 0.1) {
        tmp.lerp(sockCol, 0.85)
      }
    } else if (type === 'stars') {
      const k = 3 + scale * 6
      const cxi = Math.floor(x * k), cyi = Math.floor(y * k), czi = Math.floor(z * k)
      const h = hash3i(cxi, cyi, czi)
      if (h < 0.22 + amt * 0.2) {
        const px = x * k - cxi - (0.25 + hash3i(cxi + 9, cyi, czi) * 0.5)
        const py = y * k - cyi - (0.25 + hash3i(cxi, cyi + 9, czi) * 0.5)
        const pz = z * k - czi - (0.25 + hash3i(cxi, cyi, czi + 9) * 0.5)
        const dist = Math.sqrt(px * px + py * py + pz * pz)
        const r = 0.12 + hash3i(cxi + 3, cyi + 3, czi) * 0.14
        tmp.lerp(pat, smoothstepJ(r, r * 0.5, dist) * patGate)
      }
    }

    // 吻部略深
    if (z > marks.snoutTipZ - d.H * 0.5 && y < marks.snoutTopY + d.H * 0.15 && type !== 'socks') {
      tmp.lerp(noseTint, 0.16)
    }
    // 耳朵深色
    for (const e of marks.ears) {
      const dx = x - e.x, dy = y - e.y, dz = z - e.z
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (dist < d.earR * 1.5) tmp.lerp(noseTint, smoothstepJ(d.earR * 1.5, d.earR * 0.6, dist) * 0.4)
    }
    // 足端略深
    if (y < d.legR * 1.2 && type !== 'socks') tmp.lerp(noseTint, 0.12)
    // 細微毛噪
    const j = (valueNoise3(x * 22, y * 22, z * 22) - 0.5) * 0.03
    out[0] = Math.max(0, Math.min(1, tmp.r + j))
    out[1] = Math.max(0, Math.min(1, tmp.g + j))
    out[2] = Math.max(0, Math.min(1, tmp.b + j))
  }
}
function smoothstepJ(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// ---------- 建造器 ----------
export class CapyBuilder {
  constructor() {
    this.group = new THREE.Group()
    this.bodyMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap() })
    this.outMat = outlineMaterial(0.02, 0x3a2a1e, 0.012)
    this.bodyMesh = null
    this.outlineMesh = null
    this.headFrame = null
    this.refs = {}
    this.dims = null
    this.marks = null
    this.spec = null
    this.params = null
    this.basePositions = null
    this.groundY = 0
  }

  build(params, quality = 'high') {
    this.params = params
    const d = deriveDims(params.shape)
    const spec = poseSpec(params.pose, d)
    this.dims = d
    this.spec = spec
    const { field, marks } = buildField(d, spec)
    this.marks = marks

    // 邊界（涵蓋所有基元 + 腿的端點 + 餘裕）
    let topY = marks.headC.y + d.H * 1.3
    let halfX = Math.max(d.bodyR * 1.6, d.H * 1.1) + 0.3
    let minY = -0.3
    let minZ = -d.bz - d.bodyR * 1.2 - 0.3
    let maxZ = marks.snoutTipZ + 0.45
    if (!spec.hideLegs) {
      const dv = new THREE.Vector3()
      for (const l of spec.legs) {
        dv.set(...l.dir).normalize()
        const ex = l.hip[0] + dv.x * l.len, ey = l.hip[1] + dv.y * l.len, ez = l.hip[2] + dv.z * l.len
        const m = l.rb + 0.2
        halfX = Math.max(halfX, Math.abs(ex) + m)
        minY = Math.min(minY, ey - m)
        topY = Math.max(topY, ey + m)
        minZ = Math.min(minZ, ez - m)
        maxZ = Math.max(maxZ, ez + m)
      }
    }
    const bounds = { min: [-halfX, minY, minZ], max: [halfX, topY + 0.3, maxZ] }
    const res = quality === 'high' ? 80 : 42

    const t0 = performance.now()
    const mesh = surfaceNets(field, bounds, res)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3))
    geo.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3))
    geo.setIndex(new THREE.BufferAttribute(mesh.indices, 1))
    this._applyColors(geo, params, d, marks)
    if (import.meta.env?.DEV) {
      console.debug(`[capy] mesh ${mesh.positions.length / 3} verts, ${(performance.now() - t0).toFixed(0)}ms`)
    }

    // 主體網格（重建時汰換幾何）
    if (!this.bodyMesh) {
      this.bodyMesh = new THREE.Mesh(geo, this.bodyMat)
      this.bodyMesh.castShadow = true
      this.bodyMesh.receiveShadow = false
      this.outlineMesh = new THREE.Mesh(geo, this.outMat)
      this.group.add(this.bodyMesh, this.outlineMesh)
    } else {
      this.bodyMesh.geometry.dispose()
      this.bodyMesh.geometry = geo
      this.outlineMesh.geometry = geo
    }
    this.basePositions = new Float32Array(mesh.positions)
    this.outMat.uniforms.uFuzz.value = params.shape.fuzz ? 0.014 : 0.003

    this._buildFace(params, d, marks, spec)
    this._applyGroupTransform(spec)
    this._buildExtras(spec, d)
    this._clearMotionLegs()
    if (spec.motionRig) this._buildMotionLegs(params, d)
    return this
  }

  // 只重算顏色與臉部材質（毛色切換用，不重建網格）
  recolor(params) {
    this.params = params
    if (!this.bodyMesh) return
    this._applyColors(this.bodyMesh.geometry, params, this.dims, this.marks)
    this._faceColors(params)
    this.setLid(0)
    this.outMat.uniforms.uFuzz.value = params.shape.fuzz ? 0.014 : 0.003
    if (this.motionLegs && this.spec?.motionRig) this._buildMotionLegs(params, this.dims)
  }

  // 只換頭頂配件（不重建網格）
  setAccessory(params) {
    this.params = params
    if (this.headFrame) this._buildAccessory(params, this.dims)
  }

  // 只更新眼睛（顏色/瞳孔/眼皮，不重建網格）
  updateEyes(params) {
    this.params = params
    this._faceColors(params)
    this.setLid(0)
  }

  _applyColors(geo, params, d, marks) {
    const pos = geo.getAttribute('position')
    const nor = geo.getAttribute('normal')
    const n = pos.count
    const colors = new Float32Array(n * 3)
    const fn = makeColorFn(params, d, marks)
    this._lastColorFn = fn
    const out = [0, 0, 0]
    for (let i = 0; i < n; i++) {
      fn(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i), out)
      colors[i * 3] = out[0]; colors[i * 3 + 1] = out[1]; colors[i * 3 + 2] = out[2]
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  }

  _buildFace(params, d, marks, spec) {
    if (this.headFrame) {
      this.headFrame.traverse(o => { if (o.geometry) o.geometry.dispose() })
      this.group.remove(this.headFrame)
    }
    const H = d.H
    const hf = new THREE.Group()
    hf.position.set(0, marks.headC.y, marks.headC.z)
    hf.rotation.x = spec.headPitch
    this.headFrame = hf
    this.group.add(hf)

    // 由頭部 SDF ray-march 找表面點，讓五官貼合任何體型
    const headFn = marks.headFn
    const hc = marks.headC
    const trace = (offX, offY, offZ, dirX, dirY, dirZ) => {
      const dl = Math.hypot(dirX, dirY, dirZ)
      dirX /= dl; dirY /= dl; dirZ /= dl
      let x = hc.x + offX, y = hc.y + offY, z = hc.z + offZ
      for (let i = 0; i < 64; i++) {
        const dist = headFn(x, y, z)
        if (dist > -0.006) break
        const step = Math.max(-dist * 0.85, 0.012)
        x += dirX * step; y += dirY * step; z += dirZ * step
      }
      return { pos: new THREE.Vector3(x - hc.x, y - hc.y, z - hc.z), dir: new THREE.Vector3(dirX, dirY, dirZ) }
    }
    const Z_AXIS = new THREE.Vector3(0, 0, 1)

    const e = H * 0.145
    const mkEye = (side) => {
      const t = trace(side * H * 0.15, H * 0.15, H * 0.18, side * 0.72, 0.3, 0.63)
      const g = new THREE.Group()
      g.position.copy(t.pos).addScaledVector(t.dir, -e * 0.3)
      g.quaternion.setFromUnitVectors(Z_AXIS, t.dir)
      const iris = new THREE.Mesh(new THREE.SphereGeometry(e, 20, 14), toonMat('#ffffff'))
      iris.scale.z = 0.66
      const irisM = new THREE.Mesh(new THREE.SphereGeometry(e * 0.85, 20, 14), toonMat(params.eyes.color))
      irisM.position.z = e * 0.3
      irisM.scale.z = 0.42
      const pupil = new THREE.Mesh(
        new THREE.SphereGeometry(e * 0.48, 16, 12),
        new THREE.MeshBasicMaterial({ color: '#1c1512' }),
      )
      pupil.position.z = e * 0.5
      pupil.scale.z = 0.42
      const hi = new THREE.Mesh(
        new THREE.SphereGeometry(e * 0.17, 10, 8),
        new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      )
      hi.position.set(e * 0.26, e * 0.3, e * 0.6)
      // 眼皮：半球罩，rotation.x 由 setLid 控制
      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(e * 1.12, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
        toonMat(new THREE.Color(params.coat.base).multiplyScalar(0.92)),
      )
      lid.rotation.x = -1.6
      g.add(iris, irisM, pupil, hi, lid)
      g.userData = { irisM, pupil, lid, hi }
      hf.add(g)
      return g
    }
    const eyeL = mkEye(1)
    const eyeR = mkEye(-1)

    // 鼻子（大方鼻）：從吻部內出發 march 到吻部上前緣
    const tn2 = trace(0, -H * 0.12, H * 0.55, 0, 0.5, 0.87)
    const noseG = new THREE.Group()
    noseG.position.copy(tn2.pos).addScaledVector(tn2.dir, -H * 0.03)
    noseG.quaternion.setFromUnitVectors(Z_AXIS, tn2.dir)
    const nose = new THREE.Mesh(new THREE.SphereGeometry(H * 0.19, 18, 12), toonMat('#4a3226'))
    nose.scale.set(1, 0.72, 0.42)
    const nMat = new THREE.MeshBasicMaterial({ color: '#241812' })
    const no1 = new THREE.Mesh(new THREE.SphereGeometry(H * 0.042, 8, 6), nMat)
    no1.position.set(H * 0.085, H * 0.03, H * 0.075)
    no1.scale.y = 1.5
    const no2 = no1.clone(); no2.position.x = -H * 0.085
    noseG.add(nose, no1, no2)
    hf.add(noseG)

    // 嘴：march 到吻部前下緣（淡定的「一」字嘴）
    const tm = trace(0, -H * 0.18, H * 0.5, 0, -0.3, 0.95)
    const mouthG = new THREE.Group()
    mouthG.position.copy(tm.pos).addScaledVector(tm.dir, -H * 0.01)
    mouthG.quaternion.setFromUnitVectors(Z_AXIS, tm.dir)
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(H * 0.24, H * 0.024, H * 0.02), new THREE.MeshBasicMaterial({ color: '#3a281e' }))
    mouthG.add(mouth)
    hf.add(mouthG)

    // 鬍鬚：從吻部兩側扇形展開
    const whiskMat = new THREE.MeshBasicMaterial({ color: '#efe8da', transparent: true, opacity: 0.55 })
    for (const side of [1, -1]) {
      const tw = trace(side * H * 0.1, -H * 0.12, H * 0.5, side * 0.78, -0.1, 0.62)
      for (let i = 0; i < 3; i++) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.002, H * 0.46, 4), whiskMat)
        w.position.copy(tw.pos).addScaledVector(tw.dir, H * 0.16)
        w.position.y -= i * H * 0.045
        w.rotation.z = side * (1.4 - i * 0.2)
        w.rotation.y = side * 0.4
        hf.add(w)
      }
    }

    this._buildAccessory(params, d)
    this.refs = { eyeL, eyeR, nose }
    this._faceColors(params)
    this.setLid(0)
  }

  _buildAccessory(params, d) {
    if (this.accessory) {
      this.accessory.traverse(o => { if (o.geometry) o.geometry.dispose() })
      this.headFrame.remove(this.accessory)
      this.accessory = null
    }
    if (params.accessory === 'none') return
    const H = d.H
    const g = new THREE.Group()
    g.position.set(0, H * 0.62, -H * 0.02)
    if (params.accessory === 'mikan' || params.accessory === 'yuzu') {
      const isYuzu = params.accessory === 'yuzu'
      const r = H * (isYuzu ? 0.34 : 0.28)
      const fruit = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), toonMat(isYuzu ? '#e5c93e' : '#e8862e'))
      fruit.scale.y = 0.82
      fruit.position.y = r * 0.72
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.08, r * 0.1, r * 0.35, 6), toonMat('#7a8a4a'))
      stem.position.y = r * 1.5
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(r * 0.28, 10, 8), toonMat('#6a9a4e'))
      leaf.scale.set(1.6, 0.35, 0.7)
      leaf.position.set(r * 0.3, r * 1.55, 0)
      leaf.rotation.z = -0.35
      g.add(fruit, stem, leaf)
    } else if (params.accessory === 'bird') {
      const body = new THREE.Mesh(new THREE.SphereGeometry(H * 0.24, 16, 12), toonMat('#fbf2da'))
      body.scale.set(0.92, 0.85, 1.15)
      body.position.y = H * 0.2
      const head = new THREE.Mesh(new THREE.SphereGeometry(H * 0.16, 14, 10), toonMat('#fbf2da'))
      head.position.set(0, H * 0.42, H * 0.14)
      const beak = new THREE.Mesh(new THREE.ConeGeometry(H * 0.05, H * 0.1, 8), toonMat('#e8944a'))
      beak.rotation.x = Math.PI / 2
      beak.position.set(0, H * 0.4, H * 0.3)
      const eyeMat = new THREE.MeshBasicMaterial({ color: '#241812' })
      const be1 = new THREE.Mesh(new THREE.SphereGeometry(H * 0.028, 8, 6), eyeMat)
      be1.position.set(H * 0.09, H * 0.46, H * 0.24)
      const be2 = be1.clone(); be2.position.x = -H * 0.09
      const tail = new THREE.Mesh(new THREE.SphereGeometry(H * 0.1, 8, 6), toonMat('#e8d9b8'))
      tail.scale.set(0.6, 0.35, 1.4)
      tail.position.set(0, H * 0.22, -H * 0.26)
      tail.rotation.x = -0.5
      g.add(body, head, beak, be1, be2, tail)
    }
    this.accessory = g
    this.headFrame.add(g)
  }

  _faceColors(params) {
    const { eyeL, eyeR } = this.refs
    if (!eyeL) return
    eyeL.userData.irisM.material.color.set(params.eyes.color)
    eyeR.userData.irisM.material.color.set(params.eyes.hetero ? params.eyes.color2 : params.eyes.color)
    const ps = 0.3 + params.eyes.pupil * 0.45
    for (const eg of [eyeL, eyeR]) {
      eg.userData.pupil.scale.set(ps, ps, ps * 0.6)
      eg.userData.lid.material.color.set(new THREE.Color(params.coat.base).multiplyScalar(0.92))
    }
  }

  // 眼皮：v = 0（全開）~ 1（全閉）；基底為 max(參數眼皮, 姿勢加成)
  setLid(blink = 0) {
    const base = Math.max(this.params?.eyes.lid ?? 0.3, this.spec?.lidBias ?? 0)
    const v = Math.min(1, base * 0.72 + blink)
    for (const eg of [this.refs.eyeL, this.refs.eyeR]) {
      if (!eg) continue
      eg.userData.lid.rotation.x = -1.6 + v * 1.5
    }
  }

  _applyGroupTransform(spec) {
    this.group.rotation.set(...spec.groupRot)
    this.group.position.set(0, 0, 0)
    this.group.updateMatrixWorld(true)
    if (spec.noGroundShift) {
      this.groundY = 0
    } else {
      const box = new THREE.Box3().setFromObject(this.bodyMesh)
      this.groundY = -box.min.y + 0.01
    }
    this.group.position.y = this.groundY
    this.group.updateMatrixWorld(true)
  }

  _buildExtras(spec, d) {
    if (this.tub) {
      this.tub.traverse(o => { if (o.geometry) o.geometry.dispose() })
      this.group.remove(this.tub)
      this.tub = null
    }
    if (spec.extras !== 'tub') return
    // 溫泉木桶：桶身 + 桶箍 + 水面 + 漂浮蜜柑
    const R = Math.max(d.bz + d.bodyR * 0.85, d.bodyR * 2.2)
    const h = spec.bodyCY + d.bodyR * 0.55
    const tub = new THREE.Group()
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.94, h, 28, 1, true), toonMat('#8a6a48', { side: THREE.DoubleSide }))
    wall.position.y = h / 2 - this.groundY * 0 // 桶底貼地（群組已被抬升，扣回）
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, R * 0.05, 10, 28), toonMat('#6e5238'))
    rim.rotation.x = Math.PI / 2
    rim.position.y = h
    const band = new THREE.Mesh(new THREE.TorusGeometry(R * 0.985, R * 0.03, 8, 28), toonMat('#4e3a28'))
    band.rotation.x = Math.PI / 2
    band.position.y = h * 0.4
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(R * 0.96, 28),
      new THREE.MeshToonMaterial({ color: '#9fd8d2', gradientMap: gradientMap(), transparent: true, opacity: 0.82 }),
    )
    water.rotation.x = -Math.PI / 2
    water.position.y = h * 0.86
    tub.add(wall, rim, band, water)
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), toonMat('#e8862e'))
      const a = i * 2.1 + 0.7
      m.position.set(Math.cos(a) * R * 0.68, h * 0.88, Math.sin(a) * R * 0.68)
      m.scale.y = 0.8
      tub.add(m)
    }
    // 蒸氣（main 迴圈中依 userData.steam 動畫）
    const steam = []
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 10, 8),
        new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthWrite: false }),
      )
      const a = i * 2.4 + 1.2
      s.position.set(Math.cos(a) * R * 0.45, h + 0.2, Math.sin(a) * R * 0.45)
      s.userData = { phase: i * 0.33, baseY: h + 0.15, x: s.position.x, z: s.position.z }
      steam.push(s)
      tub.add(s)
    }
    tub.userData.steam = steam
    // 群組被 groundY 抬升過，桶要貼世界地面
    tub.position.y = -this.groundY
    this.tub = tub
    this.group.add(tub)
  }

  // Motion 模式的獨立腿：髖部樞紐 + 膠囊網格（毛色沿用身體取樣）
  _clearMotionLegs() {
    if (!this.motionLegs) return
    for (const p of this.motionLegs) {
      p.children[0]?.geometry.dispose()
      this.group.remove(p)
    }
    this.motionLegs = null
  }

  _buildMotionLegs(params, d) {
    this._clearMotionLegs()
    this.motionLegs = []
    const hipY = d.bodyCY - d.bodyR * 0.35
    const hx = d.bodyR * 0.52, fz = d.bz * 0.62, rz = -d.bz * 0.62
    const total = Math.max(d.legR * 2.4, hipY - 0.02)
    const cyl = Math.max(0.04, total - d.legR * 2)
    for (const [x, z, front] of [[hx, fz, 1], [-hx, fz, 1], [hx, rz, 0], [-hx, rz, 0]]) {
      const pivot = new THREE.Group()
      pivot.position.set(x, hipY, z)
      const geo = new THREE.CapsuleGeometry(d.legR, cyl, 4, 12)
      this._colorCapsule(geo, x, hipY - total / 2, z)
      const mesh = new THREE.Mesh(geo, this.bodyMat)
      mesh.position.y = -total / 2
      mesh.castShadow = true
      const outline = new THREE.Mesh(geo, this.outMat)
      outline.position.y = -total / 2
      pivot.add(mesh, outline)
      pivot.userData.front = !!front
      this.group.add(pivot)
      this.motionLegs.push(pivot)
    }
  }

  _colorCapsule(geo, cx, cyC, cz) {
    const fn = this._lastColorFn
    if (!fn) return
    const pos = geo.getAttribute('position')
    const nor = geo.getAttribute('normal')
    const colors = new Float32Array(pos.count * 3)
    const out = [0, 0, 0]
    for (let i = 0; i < pos.count; i++) {
      fn(cx + pos.getX(i), cyC + pos.getY(i), cz + pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i), out)
      colors[i * 3] = out[0]; colors[i * 3 + 1] = out[1]; colors[i * 3 + 2] = out[2]
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  }

  // 世界座標碰撞盒（給玩具物理）
  getCollider() {
    if (!this.bodyMesh) return null
    const box = new THREE.Box3().setFromObject(this.bodyMesh)
    const center = box.getCenter(new THREE.Vector3())
    const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5)
    half.multiplyScalar(0.86) // SDF 圓潤，稍縮
    return { center, half }
  }

  // GLB 匯出用：標準材質複本
  toExportGroup() {
    const g = new THREE.Group()
    g.name = 'capybara'
    const body = new THREE.Mesh(
      this.bodyMesh.geometry.clone(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
    )
    body.name = 'body'
    g.add(body)
    const hf = this.headFrame.clone(true)
    hf.traverse(o => {
      if (o.material) {
        const col = o.material.color?.clone() ?? new THREE.Color('#ffffff')
        o.material = new THREE.MeshStandardMaterial({ color: col, roughness: 0.9, metalness: 0 })
      }
    })
    g.add(hf)
    g.rotation.copy(this.group.rotation)
    g.position.copy(this.group.position)
    return g
  }
}
