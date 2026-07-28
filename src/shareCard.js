// 收藏卡：離屏渲染水豚 → 2D 合成 → PNG
import * as THREE from 'three'
import { tn, currentLang } from './i18n.js'
import { COATS, PATTERN_TYPES, POSES } from './coats.js'

const THEMES = ['dots', 'checks', 'confetti', 'waves']
const THEME_NAMES = { dots: { zh: '圓點', en: 'Dots' }, checks: { zh: '格紋', en: 'Checks' }, confetti: { zh: '彩紙', en: 'Confetti' }, waves: { zh: '波紋', en: 'Waves' } }
const L = {
  coat: { zh: '毛色', en: 'Coat' },
  pattern: { zh: '花紋', en: 'Pattern' },
  pose: { zh: '姿勢', en: 'Pose' },
  no: { zh: (n) => `第 ${n} 隻 / 9999`, en: (n) => `No. ${n} / 9999` },
}

let offRenderer = null

function capture(builder) {
  if (!offRenderer) {
    offRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    offRenderer.setSize(900, 900)
    offRenderer.setClearColor(0x000000, 0)
  }
  const temp = new THREE.Scene()
  const hemi = new THREE.HemisphereLight('#fff8ec', '#d8c8a8', 0.95)
  const dir = new THREE.DirectionalLight('#fff2dc', 1.5)
  dir.position.set(3.5, 6, 4.5)
  temp.add(hemi, dir)

  const prevParent = builder.group.parent
  temp.add(builder.group)
  const box = new THREE.Box3().setFromObject(builder.group)
  const center = box.getCenter(new THREE.Vector3())
  const sphere = box.getBoundingSphere(new THREE.Sphere())
  const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 60)
  const az = 0.55, el = 0.3, dist = sphere.radius * 2.9
  cam.position.set(
    center.x + Math.sin(az) * Math.cos(el) * dist,
    center.y + Math.sin(el) * dist,
    center.z + Math.cos(az) * Math.cos(el) * dist,
  )
  cam.lookAt(center)
  offRenderer.render(temp, cam)
  if (prevParent) prevParent.add(builder.group)
  return offRenderer.domElement
}

// ---------- 2D 合成 ----------
function mix(hex, hex2, tt) {
  const a = new THREE.Color(hex), b = new THREE.Color(hex2)
  a.lerp(b, tt)
  return `#${a.getHexString()}`
}
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function drawThemeBg(ctx, W, H, theme, pal, seedNo) {
  ctx.fillStyle = pal.bgSoft
  ctx.fillRect(0, 0, W, H)
  ctx.save()
  if (theme === 'dots') {
    ctx.fillStyle = pal.accSoft
    for (let y = 0; y < H + 60; y += 74) {
      for (let x = 0; x < W + 60; x += 74) {
        const ox = (Math.floor(y / 74) % 2) * 37
        ctx.beginPath()
        ctx.arc(x + ox, y, 13, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  } else if (theme === 'checks') {
    ctx.fillStyle = pal.accSoft
    ctx.globalAlpha = 0.55
    const s = 86
    for (let y = 0; y < H; y += s) {
      for (let x = 0; x < W; x += s) {
        if ((Math.floor(x / s) + Math.floor(y / s)) % 2 === 0) ctx.fillRect(x, y, s, s)
      }
    }
  } else if (theme === 'confetti') {
    let rnd = seedNo * 7919 + 13
    const next = () => { rnd = (rnd * 1103515245 + 12345) % 2147483648; return rnd / 2147483648 }
    const cols = [pal.acc, pal.accSoft, pal.third, '#ffffff']
    for (let i = 0; i < 130; i++) {
      ctx.save()
      ctx.translate(next() * W, next() * H)
      ctx.rotate(next() * Math.PI)
      ctx.fillStyle = cols[Math.floor(next() * cols.length)]
      ctx.globalAlpha = 0.7
      if (next() > 0.5) ctx.fillRect(-9, -4, 18, 8)
      else { ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill() }
      ctx.restore()
    }
  } else { // waves
    ctx.strokeStyle = pal.accSoft
    ctx.lineWidth = 10
    for (let y = -20; y < H + 40; y += 56) {
      ctx.beginPath()
      for (let x = -20; x <= W + 20; x += 8) {
        const yy = y + Math.sin((x + y) * 0.035) * 12
        x === -20 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy)
      }
      ctx.stroke()
    }
  }
  ctx.restore()
}

function compose(canvas, snap, state, themeIdx) {
  const { params, meta } = state
  const lang = currentLang()
  const ctx = canvas.getContext('2d')
  const W = canvas.width, H = canvas.height
  const c = params.coat
  const pal = {
    bgSoft: mix(c.base, '#ffffff', 0.72),
    accSoft: mix(c.pattern, '#ffffff', 0.55),
    acc: mix(c.pattern, '#ffffff', 0.15),
    third: mix(c.belly, '#ffffff', 0.3),
    ink: '#5b4636',
    soft: '#8a7460',
  }
  drawThemeBg(ctx, W, H, THEMES[themeIdx % THEMES.length], pal, meta.no)

  // 內卡
  rr(ctx, 46, 46, W - 92, H - 92, 40)
  ctx.fillStyle = 'rgba(255,252,246,0.94)'
  ctx.fill()
  if (meta.rarity === 'AR') {
    const g = ctx.createLinearGradient(46, 46, W - 46, H - 46)
    ;['#e86ea0', '#9a6ee8', '#4aa8e8', '#4ae0b0', '#e8c94a'].forEach((col, i) => g.addColorStop(i / 4, col))
    ctx.strokeStyle = g
    ctx.lineWidth = 10
  } else if (meta.rarity === 'SR') {
    ctx.strokeStyle = '#e3b04c'
    ctx.lineWidth = 8
  } else {
    ctx.strokeStyle = mix(c.base, '#ffffff', 0.25)
    ctx.lineWidth = 6
  }
  rr(ctx, 46, 46, W - 92, H - 92, 40)
  ctx.stroke()

  // 標題
  const fontZh = '"Noto Sans TC", "Microsoft JhengHei", sans-serif'
  ctx.fillStyle = pal.ink
  ctx.font = `800 64px ${fontZh}`
  ctx.fillText(`CAPY #${String(meta.no).padStart(4, '0')}`, 92, 150)
  ctx.font = `400 30px ${fontZh}`
  ctx.fillStyle = pal.soft
  ctx.fillText(L.no[lang](meta.no), 94, 196)

  // 稀有度徽章
  const bx = W - 92 - 150, by = 96, bw = 150, bh = 62
  rr(ctx, bx, by, bw, bh, 31)
  if (meta.rarity === 'AR') {
    const g = ctx.createLinearGradient(bx, by, bx + bw, by + bh)
    ;['#e86ea0', '#9a6ee8', '#4aa8e8', '#4ae0b0'].forEach((col, i) => g.addColorStop(i / 3, col))
    ctx.fillStyle = g
  } else if (meta.rarity === 'SR') {
    const g = ctx.createLinearGradient(bx, by, bx + bw, by + bh)
    g.addColorStop(0, '#e3a63c'); g.addColorStop(1, '#f2c96a')
    ctx.fillStyle = g
  } else ctx.fillStyle = '#9aa7b4'
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = `800 34px ${fontZh}`
  ctx.textAlign = 'center'
  ctx.fillText(meta.rarity, bx + bw / 2, by + 43)
  ctx.textAlign = 'left'

  // 圖像框 + 水豚
  rr(ctx, 86, 226, W - 172, W - 172, 30)
  ctx.fillStyle = mix(c.base, '#ffffff', 0.85)
  ctx.fill()
  ctx.save()
  rr(ctx, 86, 226, W - 172, W - 172, 30)
  ctx.clip()
  ctx.drawImage(snap, 86, 226, W - 172, W - 172)
  ctx.restore()

  // AR 撒星
  if (meta.rarity === 'AR') {
    ctx.fillStyle = '#f2d24e'
    ctx.font = '42px serif'
    ;[[120, 300], [W - 150, 280], [140, 980], [W - 130, 1010], [W / 2, 250]].forEach(([x, y], i) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(i * 0.6); ctx.fillText('✦', 0, 0); ctx.restore()
    })
  }

  // 資訊列
  const coatDef = COATS.find(k => k.id === c.presetId)
  const coatName = coatDef ? tn(coatDef.name) : (lang === 'zh' ? '自訂' : 'Custom')
  const patName = tn(PATTERN_TYPES.find(pt => pt.id === c.patternType)?.name)
  const poseName = tn(POSES.find(ps => ps.id === params.pose)?.name)
  let ty = 1148
  ctx.font = `700 36px ${fontZh}`
  ctx.fillStyle = pal.ink
  ctx.fillText(`${L.coat[lang]}｜${coatName}`, 94, ty)
  ctx.font = `400 28px ${fontZh}`
  ctx.fillStyle = pal.soft
  ctx.fillText(`${L.pattern[lang]}：${patName}　${L.pose[lang]}：${poseName}`, 94, ty + 46)

  // 色票
  const sw = [c.base, c.pattern, c.belly, params.eyes.color]
  sw.forEach((col, i) => {
    ctx.beginPath()
    ctx.arc(W - 92 - (sw.length - 1 - i) * 60 - 24, ty - 12, 21, 0, Math.PI * 2)
    ctx.fillStyle = col
    ctx.fill()
    ctx.strokeStyle = 'rgba(91,70,54,0.25)'
    ctx.lineWidth = 3
    ctx.stroke()
  })

  // 底部
  ctx.strokeStyle = 'rgba(91,70,54,0.15)'
  ctx.lineWidth = 2
  ctx.beginPath(); ctx.moveTo(94, 1252); ctx.lineTo(W - 94, 1252); ctx.stroke()
  ctx.font = `700 26px ${fontZh}`
  ctx.fillStyle = pal.ink
  ctx.fillText('CAPY GENERATOR', 94, 1300)
  ctx.font = `400 22px ${fontZh}`
  ctx.fillStyle = pal.soft
  const dateStr = new Date().toISOString().slice(0, 10)
  ctx.fillText(`seed ${params.seed.toString(16).padStart(8, '0')} · ${dateStr} · ${tn(THEME_NAMES[THEMES[themeIdx % THEMES.length]])}`, 94, 1336)
}

// ---------- 對外 ----------
export function initShareCard(builder, getState) {
  const modal = document.getElementById('cardModal')
  const canvas = document.getElementById('cardCanvas')
  let themeIdx = 0
  let snap = null

  const redraw = () => compose(canvas, snap, getState(), themeIdx)

  document.getElementById('btnCardTheme').addEventListener('click', () => { themeIdx++; redraw() })
  document.getElementById('btnCardClose').addEventListener('click', () => modal.classList.add('hidden'))
  modal.addEventListener('click', e => { if (e.target === modal) modal.classList.add('hidden') })
  document.getElementById('btnCardSave').addEventListener('click', () => {
    const { meta } = getState()
    canvas.toBlob(blob => {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `capy-${String(meta.no).padStart(4, '0')}-${meta.rarity}.png`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 3000)
    })
  })

  return {
    open() {
      const st = getState()
      themeIdx = st.meta.no % THEMES.length // 預設卡面由編號決定
      const src = capture(builder)
      // 複製快照（離屏 renderer 會被之後的渲染覆寫）
      snap = document.createElement('canvas')
      snap.width = src.width; snap.height = src.height
      snap.getContext('2d').drawImage(src, 0, 0)
      redraw()
      modal.classList.remove('hidden')
    },
  }
}
