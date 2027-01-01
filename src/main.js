// Capy Generator 主程式：場景、UI 串接、互動
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { CapyBuilder } from './capyBuilder.js'
import { paramsFromSeed, metaFromSeed } from './capyParams.js'
import { COATS, POSES, ACCESSORIES, TOYS, PATTERN_TYPES, SHAPE_SLIDERS, COAT_SLIDERS, EYE_SLIDERS } from './coats.js'
import { buildRug } from './rug.js'
import { Weather } from './weather.js'
import { ToyBox } from './toys.js'
import { initShareCard } from './shareCard.js'
import { exportGlb } from './exportGlb.js'
import { MotionMode } from './motion.js'
import { bgm } from './bgm.js'
import { setLang, t, tn, onLangChange, currentLang } from './i18n.js'
import { randomSeed } from './rng.js'
import { toonMat } from './toon.js'

// ---------- 場景 ----------
const canvas = document.getElementById('scene')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)
applySize()
camera.position.set(4.4, 3.1, 6.2)
const controls = new OrbitControls(camera, canvas)
controls.target.set(0, 0.9, 0)
controls.enableDamping = true
controls.dampingFactor = 0.08
controls.minDistance = 2.5
controls.maxDistance = 18
controls.maxPolarAngle = 1.48

const hemi = new THREE.HemisphereLight('#fff6e8', '#cdb694', 0.75)
scene.add(hemi)
const dirLight = new THREE.DirectionalLight('#fff2dc', 1.35)
dirLight.position.set(4.5, 6.5, 3.5)
dirLight.castShadow = true
dirLight.shadow.mapSize.set(2048, 2048)
dirLight.shadow.camera.left = -7
dirLight.shadow.camera.right = 7
dirLight.shadow.camera.top = 7
dirLight.shadow.camera.bottom = -7
dirLight.shadow.camera.far = 30
dirLight.shadow.radius = 6
dirLight.shadow.bias = -0.0004
scene.add(dirLight)

const ground = new THREE.Mesh(new THREE.CircleGeometry(16, 48), toonMat('#b9d29b'))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)

// 光照球（拖動改變光向）
const lightBall = new THREE.Mesh(
  new THREE.SphereGeometry(0.22, 16, 12),
  new THREE.MeshBasicMaterial({ color: '#ffd977' }),
)
const lightHalo = new THREE.Mesh(
  new THREE.SphereGeometry(0.32, 16, 12),
  new THREE.MeshBasicMaterial({ color: '#ffe9b0', transparent: true, opacity: 0.35 }),
)
lightBall.add(lightHalo)
scene.add(lightBall)
const lightSph = { az: 0.72, el: 0.72, r: 7 }
function applyLightBall() {
  const { az, el, r } = lightSph
  const x = Math.sin(az) * Math.cos(el) * r
  const y = Math.sin(el) * r
  const z = Math.cos(az) * Math.cos(el) * r
  lightBall.position.set(x, y, z)
  dirLight.position.set(x * 1.4, y * 1.4, z * 1.4)
}
applyLightBall()

// ---------- 狀態 ----------
let seed = randomSeed()
let params = paramsFromSeed(seed)
let meta = metaFromSeed(seed)
// 首次載入用清楚展示體型的姿勢（之後按「隨機遇見」才會出現泡溫泉等特殊姿勢）
if (!['stand', 'loaf', 'sit', 'stretch'].includes(params.pose)) params.pose = 'stand'

const builder = new CapyBuilder()
scene.add(builder.group)
const toybox = new ToyBox(scene)
const weather = new Weather(scene, hemi, dirLight)
weather.onSpawnFruit = () => {
  toybox.spawn(Math.random() < 0.82 ? 'mikan' : 'yuzu', {
    x: (Math.random() - 0.5) * 8, z: (Math.random() - 0.5) * 8, y: 7.5 + Math.random() * 2,
  })
}
weather.onThunder = () => bgm.thunder()

let rug = null
function rebuildRug() {
  if (rug) { scene.remove(rug); rug.traverse(o => o.geometry?.dispose()) }
  rug = buildRug(seed)
  scene.add(rug)
}

function afterRebuild() {
  toybox.setCapyCollider(builder.getCollider())
}
let rebuildTimer = null
function rebuildNow(quality = 'high') {
  // 取消拖曳中排定的預覽，避免蓋掉放開滑桿後的高品質模型。
  if (rebuildTimer !== null) {
    clearTimeout(rebuildTimer)
    rebuildTimer = null
  }
  builder.build(params, quality)
  afterRebuild()
}
function scheduleRebuild() {
  if (rebuildTimer !== null) return
  rebuildTimer = setTimeout(() => {
    rebuildTimer = null
    builder.build(params, 'low')
    afterRebuild()
  }, 70)
}

const motion = new MotionMode({
  builder, controls, camera, toybox,
  onNeedPose: (pose) => {
    params.pose = pose
    rebuildNow('high')
    syncGrids()
    $('btnMotion').classList.toggle('on', motion.on)
    $('motionHint').classList.toggle('hidden', !motion.on)
  },
})

// ---------- UI：格狀按鈕與滑桿 ----------
const $ = (id) => document.getElementById(id)

function gridButtons(container, items, isOn, onPick, withDot = false) {
  container.innerHTML = ''
  for (const item of items) {
    const b = document.createElement('button')
    if (withDot) {
      const dot = document.createElement('span')
      dot.className = 'dot'
      dot.style.background = item.base
      b.appendChild(dot)
    }
    b.appendChild(document.createTextNode(tn(item.name)))
    if (isOn(item)) b.classList.add('on')
    b.addEventListener('click', () => { onPick(item); syncGrids() })
    container.appendChild(b)
  }
}

function sliderRow(container, def, getVal, onInput, onChange) {
  const row = document.createElement('div')
  row.className = 'sliderrow'
  const label = document.createElement('label')
  label.textContent = tn(def.name)
  const input = document.createElement('input')
  input.type = 'range'
  input.min = '0'; input.max = '1'; input.step = '0.01'
  input.value = String(getVal())
  input.dataset.slider = def.id
  input.addEventListener('input', () => onInput(parseFloat(input.value)))
  if (onChange) input.addEventListener('change', () => onChange(parseFloat(input.value)))
  row.append(label, input)
  container.appendChild(row)
}

function renderPanels() {
  gridButtons($('poseGrid'), POSES, it => it.id === params.pose, it => motion.selectPose(it.id))
  gridButtons($('coatGrid'), COATS, it => it.id === params.coat.presetId, it => {
    Object.assign(params.coat, {
      presetId: it.id, base: it.base, belly: it.belly, pattern: it.pattern,
      patternType: it.patternType, patternAmt: it.patternAmt, patternScale: it.patternScale, bellyAmt: it.bellyAmt,
    })
    params.eyes.color = it.eye
    builder.recolor(params)
    syncInputs()
    updateMeta()
  }, true)
  gridButtons($('accGrid'), ACCESSORIES, it => it.id === params.accessory, it => {
    params.accessory = it.id
    builder.setAccessory(params)
  })
  gridButtons($('toyGrid'), TOYS, () => false, it => toybox.spawn(it.id))

  const sel = $('patternType')
  sel.innerHTML = ''
  for (const pt of PATTERN_TYPES) {
    const o = document.createElement('option')
    o.value = pt.id
    o.textContent = tn(pt.name)
    sel.appendChild(o)
  }
  sel.value = params.coat.patternType

  $('shapeSliders').innerHTML = ''
  for (const def of SHAPE_SLIDERS) {
    sliderRow($('shapeSliders'), def,
      () => params.shape[def.id],
      v => { params.shape[def.id] = v; markCustom(); scheduleRebuild() },
      () => rebuildNow('high'))
  }
  $('coatSliders').innerHTML = ''
  for (const def of COAT_SLIDERS) {
    sliderRow($('coatSliders'), def,
      () => params.coat[def.id],
      v => { params.coat[def.id] = v; markCustom(); builder.recolor(params) })
  }
  $('eyeSliders').innerHTML = ''
  for (const def of EYE_SLIDERS) {
    sliderRow($('eyeSliders'), def,
      () => params.eyes[def.id],
      v => { params.eyes[def.id] = v; builder.updateEyes(params) })
  }
}

function markCustom() { /* 花色仍沿用 presetId，體型微調不影響編號 */ }

function syncGrids() {
  const on = (grid, pred) => {
    const items = { poseGrid: POSES, coatGrid: COATS, accGrid: ACCESSORIES }[grid]
    ;[...$(grid).children].forEach((b, i) => b.classList.toggle('on', pred(items[i])))
  }
  on('poseGrid', it => it.id === params.pose)
  on('coatGrid', it => it.id === params.coat.presetId)
  on('accGrid', it => it.id === params.accessory)
}

function syncInputs() {
  $('baseColor').value = `#${new THREE.Color(params.coat.base).getHexString()}`
  $('patternColor').value = `#${new THREE.Color(params.coat.pattern).getHexString()}`
  $('bellyColor').value = `#${new THREE.Color(params.coat.belly).getHexString()}`
  $('eyeColor').value = `#${new THREE.Color(params.eyes.color).getHexString()}`
  $('eyeColor2').value = `#${new THREE.Color(params.eyes.color2).getHexString()}`
  $('heteroToggle').checked = params.eyes.hetero
  $('eyeColor2Wrap').classList.toggle('hidden', !params.eyes.hetero)
  $('fuzzToggle').checked = params.shape.fuzz
  $('patternType').value = params.coat.patternType
  document.querySelectorAll('#shapeSliders input').forEach(i => { i.value = String(params.shape[i.dataset.slider]) })
  document.querySelectorAll('#coatSliders input').forEach(i => { i.value = String(params.coat[i.dataset.slider]) })
  document.querySelectorAll('#eyeSliders input').forEach(i => { i.value = String(params.eyes[i.dataset.slider]) })
}

function updateMeta() {
  $('metaNo').textContent = t('metaNo').replace('{n}', meta.no)
  const badge = $('metaRarity')
  badge.textContent = meta.rarity
  badge.className = `badge ${meta.rarity.toLowerCase()}`
  const coatDef = COATS.find(c => c.id === params.coat.presetId)
  $('metaCoat').textContent = coatDef ? tn(coatDef.name) : (currentLang() === 'zh' ? '自訂' : 'Custom')
  $('metaSeed').textContent = `seed ${seed.toString(16).padStart(8, '0')}`
}

// ---------- UI：固定控件 ----------
document.querySelectorAll('.panel-head').forEach(h => {
  h.addEventListener('click', () => h.parentElement.classList.toggle('open'))
})

$('btnRandom').addEventListener('click', () => {
  if (motion.on) toggleMotion(false)
  seed = randomSeed()
  params = paramsFromSeed(seed)
  meta = metaFromSeed(seed)
  rebuildNow('high')
  rebuildRug()
  renderPanels()
  syncInputs()
  updateMeta()
})

for (const [id, path] of [['baseColor', 'base'], ['patternColor', 'pattern'], ['bellyColor', 'belly']]) {
  $(id).addEventListener('input', () => {
    params.coat[path] = $(id).value
    params.coat.presetId = 'custom'
    builder.recolor(params)
    syncGrids()
    updateMeta()
  })
}
$('patternType').addEventListener('change', () => {
  params.coat.patternType = $('patternType').value
  params.coat.presetId = 'custom'
  builder.recolor(params)
  syncGrids()
  updateMeta()
})
$('eyeColor').addEventListener('input', () => { params.eyes.color = $('eyeColor').value; builder.updateEyes(params) })
$('eyeColor2').addEventListener('input', () => { params.eyes.color2 = $('eyeColor2').value; builder.updateEyes(params) })
$('heteroToggle').addEventListener('change', () => {
  params.eyes.hetero = $('heteroToggle').checked
  $('eyeColor2Wrap').classList.toggle('hidden', !params.eyes.hetero)
  builder.updateEyes(params)
})
$('fuzzToggle').addEventListener('change', () => {
  params.shape.fuzz = $('fuzzToggle').checked
  builder.recolor(params)
})
$('btnClearToys').addEventListener('click', () => toybox.clear())
$('btnGlb').addEventListener('click', () => {
  if (motion.on) toggleMotion(false) // rig 版沒腿，先回到一般姿勢
  exportGlb(builder, seed)
})

const card = initShareCard(builder, () => ({ params, meta }))
$('btnCard').addEventListener('click', () => {
  if (motion.on) toggleMotion(false)
  card.open()
})

$('btnBgm').addEventListener('click', () => {
  $('btnBgm').classList.toggle('on', bgm.toggle())
})

// 天氣切換 + 連點下雨觸發蜜柑雨彩蛋
let rainClicks = 0
document.querySelectorAll('#weatherGroup .chip').forEach(chip => {
  chip.addEventListener('click', () => {
    const mode = chip.dataset.weather
    if (mode === 'rain' && weather.mode === 'rain') {
      rainClicks++
      if (rainClicks >= 2) {
        const on = weather.toggleMikanRain()
        chip.textContent = on ? (currentLang() === 'zh' ? '🍊 蜜柑雨' : '🍊 Mikan Rain') : t('w_rain')
        if (!on) rainClicks = 0
      }
    } else {
      rainClicks = 0
      document.querySelector('#weatherGroup .chip[data-weather="rain"]').textContent = t('w_rain')
    }
    weather.set(mode)
    document.querySelectorAll('#weatherGroup .chip').forEach(c => c.classList.toggle('on', c === chip))
  })
})

// Motion 模式
function toggleMotion(onOff) {
  if (onOff) motion.enter(params.pose)
  else motion.exit()
  $('btnMotion').blur() // 避免焦點留在按鈕上，Space 誤觸切換
}
$('btnMotion').addEventListener('click', () => toggleMotion(!motion.on))
document.querySelectorAll('#motionHint button[data-move]').forEach(b => {
  b.addEventListener('pointerdown', e => {
    if (!motion.on || e.button !== 0) return
    e.preventDefault()
    b.setPointerCapture(e.pointerId) // 手指滑出按鈕後仍收得到放開事件
    motion.setMovePointer(e.pointerId, b.dataset.move)
  })
  const release = e => motion.setMovePointer(e.pointerId, null)
  b.addEventListener('pointerup', release)
  b.addEventListener('pointercancel', release)
  b.addEventListener('lostpointercapture', release)
})
document.querySelectorAll('#motionHint button[data-act]').forEach(b => {
  b.addEventListener('click', () => {
    if (b.dataset.act === 'jump') motion.jump()
    else motion.doAction(b.dataset.act)
    b.blur()
  })
})
addEventListener('keydown', e => {
  if (e.code === 'Escape' && motion.on) { toggleMotion(false); return }
  if (motion.setKey(e.code, true, e.key, e.repeat)) e.preventDefault()
})
addEventListener('keyup', e => { motion.setKey(e.code, false) })
// 切走視窗或分頁可能收不到放開事件，一併清掉鍵盤和觸控輸入
addEventListener('blur', () => motion.releaseKeys())
// 分頁隱藏的清鍵寫在檔案後段的 visibilitychange 處理裡（和重算畫布尺寸同一個監聽）

// 語言
document.querySelectorAll('#langGroup .chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('#langGroup .chip').forEach(c => c.classList.toggle('on', c === chip))
    setLang(chip.dataset.lang)
  })
})
onLangChange(() => { renderPanels(); syncInputs(); updateMeta() })

// ---------- 指標互動：光球拖動、玩具抓取、捏水豚 ----------
const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
let dragMode = null // 'light' | 'toy' | 'pinch'
const pinch = {
  active: false,
  anchor: new THREE.Vector3(),
  delta: new THREE.Vector3(),
  target: new THREE.Vector3(),
  plane: new THREE.Plane(),
  startWorld: new THREE.Vector3(),
  radius: 0.45,
}
let petLid = 0
let lastSqueak = 0

function setPointer(e) {
  const r = canvas.getBoundingClientRect()
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
  raycaster.setFromCamera(pointer, camera)
}

canvas.addEventListener('pointerdown', (e) => {
  setPointer(e)
  // 1. 光球
  if (raycaster.intersectObject(lightBall, true).length) {
    dragMode = 'light'
    controls.enabled = false
    canvas.setPointerCapture(e.pointerId)
    return
  }
  // 2. 玩具
  const toyHits = raycaster.intersectObjects(toybox.meshes, true)
  if (toyHits.length) {
    const toy = toybox.toyFromObject(toyHits[0].object)
    if (toy) {
      dragMode = 'toy'
      controls.enabled = false
      toybox.startDrag(toy, raycaster.ray, camera)
      canvas.setPointerCapture(e.pointerId)
      return
    }
  }
  // 3. 捏水豚
  if (builder.bodyMesh) {
    const hits = raycaster.intersectObject(builder.bodyMesh, false)
    if (hits.length) {
      dragMode = 'pinch'
      controls.enabled = false
      canvas.setPointerCapture(e.pointerId)
      const hit = hits[0]
      pinch.active = true
      pinch.startWorld.copy(hit.point)
      pinch.anchor.copy(builder.bodyMesh.worldToLocal(hit.point.clone()))
      pinch.delta.set(0, 0, 0)
      pinch.target.set(0, 0, 0)
      const camDir = camera.getWorldDirection(new THREE.Vector3())
      pinch.plane.setFromNormalAndCoplanarPoint(camDir, hit.point)
      const now = performance.now()
      if (now - lastSqueak > 350) { bgm.squeak(); lastSqueak = now }
      return
    }
  }
})
canvas.addEventListener('pointermove', (e) => {
  if (!dragMode) return
  setPointer(e)
  if (dragMode === 'light') {
    lightSph.az += e.movementX * 0.009
    lightSph.el = Math.max(0.12, Math.min(1.4, lightSph.el + e.movementY * 0.006))
    applyLightBall()
  } else if (dragMode === 'toy') {
    toybox.moveDrag(raycaster.ray)
  } else if (dragMode === 'pinch') {
    const hit = new THREE.Vector3()
    if (raycaster.ray.intersectPlane(pinch.plane, hit)) {
      const worldDelta = hit.sub(pinch.startWorld)
      if (worldDelta.length() > 0.55) worldDelta.setLength(0.55)
      const q = builder.group.getWorldQuaternion(new THREE.Quaternion()).invert()
      pinch.target.copy(worldDelta.applyQuaternion(q))
    }
  }
})
function endDrag(e) {
  if (dragMode === 'toy') toybox.endDrag()
  if (dragMode === 'pinch') pinch.active = false
  dragMode = null
  controls.enabled = true
}
canvas.addEventListener('pointerup', endDrag)
canvas.addEventListener('pointercancel', endDrag)
canvas.addEventListener('lostpointercapture', endDrag)
addEventListener('blur', endDrag)

// 捏形變形：每幀由 basePositions 重算受影響頂點
function applyPinch(dt) {
  const k = pinch.active ? 1 - Math.exp(-14 * dt) : 1 - Math.exp(-9 * dt)
  const goal = pinch.active ? pinch.target : new THREE.Vector3()
  pinch.delta.lerp(goal, k)
  const strength = pinch.delta.length()
  const geo = builder.bodyMesh?.geometry
  if (!geo || !builder.basePositions) return
  const pos = geo.getAttribute('position')
  const base = builder.basePositions
  if (strength < 0.004 && !pinch.active) {
    if (pinch.dirty) {
      pos.array.set(base)
      pos.needsUpdate = true
      pinch.dirty = false
    }
    return
  }
  const R = pinch.radius
  const ax = pinch.anchor.x, ay = pinch.anchor.y, az = pinch.anchor.z
  const dx = pinch.delta.x, dy = pinch.delta.y, dz = pinch.delta.z
  const arr = pos.array
  for (let i = 0; i < pos.count; i++) {
    const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2]
    const ddx = bx - ax, ddy = by - ay, ddz = bz - az
    const d2 = ddx * ddx + ddy * ddy + ddz * ddz
    if (d2 < R * R) {
      const w = Math.pow(1 - d2 / (R * R), 2)
      arr[i * 3] = bx + dx * w
      arr[i * 3 + 1] = by + dy * w
      arr[i * 3 + 2] = bz + dz * w
    } else {
      arr[i * 3] = bx; arr[i * 3 + 1] = by; arr[i * 3 + 2] = bz
    }
  }
  pos.needsUpdate = true
  pinch.dirty = true
}

// ---------- 待機動畫 ----------
let blinkTimer = 2.5
let blinkPhase = -1 // <0 表示沒在眨
function idleTick(dt, tt) {
  if (!motion.on) {
    builder.group.scale.y = 1 + Math.sin(tt * 2.1) * 0.011
  }
  // 溫泉蒸氣
  const steam = builder.tub?.userData.steam
  if (steam) {
    for (const s of steam) {
      const p = (s.userData.phase + tt * 0.22) % 1
      s.position.y = s.userData.baseY + p * 1.1
      s.material.opacity = 0.42 * Math.sin(p * Math.PI)
      const sc = 0.7 + p * 0.9
      s.scale.set(sc, sc * 0.8, sc)
    }
  }
  // 眨眼
  blinkTimer -= dt
  if (blinkTimer <= 0 && blinkPhase < 0) {
    blinkPhase = 0
    blinkTimer = 2.6 + Math.random() * 4
  }
  let blinkV = 0
  if (blinkPhase >= 0) {
    blinkPhase += dt / 0.13
    blinkV = blinkPhase < 1 ? blinkPhase : Math.max(0, 2 - blinkPhase)
    if (blinkPhase >= 2) blinkPhase = -1
  }
  petLid += ((pinch.active ? 0.8 : 0) - petLid) * Math.min(1, dt * 8)
  builder.setLid(Math.min(1, blinkV + petLid))
}

// ---------- 啟動 ----------
setLang('zh')
renderPanels()
syncInputs()
updateMeta()
rebuildNow('high')
rebuildRug()

let lastT = performance.now()
let tt = 0
function step(dt) {
  tt += dt
  controls.update()
  weather.tick(dt)
  toybox.step(dt)
  motion.tick(dt)
  idleTick(dt, tt)
  applyPinch(dt)
  renderer.render(scene, camera)
}
function loop() {
  requestAnimationFrame(loop)
  const now = performance.now()
  const dt = Math.min(0.05, (now - lastT) / 1000)
  lastT = now
  step(dt)
}
loop()

// 尺寸調整：resize 事件外加 ResizeObserver 與 visibilitychange 保險，
// 避免頁面在隱藏/0×0 狀態載入後畫面凍結
function applySize() {
  const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  // 保留 CSS 指定的畫布大小，讓手機工具列換行後仍能重新分配空間。
  renderer.setSize(w, h, false)
}
addEventListener('resize', applySize)
new ResizeObserver(applySize).observe(canvas)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    motion.releaseKeys()
  } else {
    applySize()
    renderer.render(scene, camera)
  }
})

// 開發用：擷取目前畫面（DevTools / 自動化測試）
if (import.meta.env.DEV) {
  window.__snap = () => {
    renderer.render(scene, camera)
    return renderer.domElement.toDataURL('image/png')
  }
  // 分頁被隱藏時 rAF 不會跑，測試用手動推進時間
  window.__tick = (dt = 1 / 60, steps = 1) => { for (let i = 0; i < steps; i++) step(dt) }
  window.__keys = (code, down, key) => motion.setKey(code, down, key)
  window.__setCam = (az, el, dist, ty = 0.9) => {
    camera.position.set(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist + ty, Math.cos(az) * Math.cos(el) * dist)
    controls.target.set(0, ty, 0)
    controls.update()
  }
  window.__state = () => ({ params, meta, seed })
  window.__setSeed = (s) => {
    seed = s >>> 0
    params = paramsFromSeed(seed)
    meta = metaFromSeed(seed)
    rebuildNow('high')
    rebuildRug()
    renderPanels()
    syncInputs()
    updateMeta()
  }
  window.__setPose = (p) => motion.selectPose(p)
  window.__setCoat = (id) => {
    const it = COATS.find(c => c.id === id)
    if (!it) return
    Object.assign(params.coat, {
      presetId: it.id, base: it.base, belly: it.belly, pattern: it.pattern,
      patternType: it.patternType, patternAmt: it.patternAmt, patternScale: it.patternScale, bellyAmt: it.bellyAmt,
    })
    params.eyes.color = it.eye
    builder.recolor(params)
  }
  window.__weather = (m) => weather.set(m)
  window.__spawnToy = (id) => toybox.spawn(id)
  window.__motion = (on) => toggleMotion(on)
  window.__card = () => card.open()
}
