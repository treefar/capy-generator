import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import postcss from 'postcss'
import { Group, PerspectiveCamera, Vector3 } from 'three'
import { MotionMode } from '../src/motion.js'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const main = read('src/main.js')
const hint = read('index.html').match(/<div id="motionHint"[^>]*>([\s\S]*?)<\/div>/)[1]

// 只替換網頁事件來源，按鈕取自實際標記，監聽器與每幀移動都跑原程式。
function setup() {
  const motion = new MotionMode({
    builder: { group: new Group(), groundY: 0 },
    controls: { target: new Vector3() },
    camera: new PerspectiveCamera(), // 面向 -Z，右方為 +X
    toybox: { moveCapy() {} },
    onNeedPose() {},
  })
  const win = new EventTarget()
  const document = new EventTarget()
  const toggle = Object.assign(new EventTarget(), { blur() {} })
  const buttons = [...hint.matchAll(/<button\b([^>]*)>/g)].map(([, attrs]) => {
    const dataset = Object.fromEntries([...attrs.matchAll(/data-(move|act)="([^"]+)"/g)].map(m => m.slice(1)))
    return Object.assign(new EventTarget(), {
      dataset, blur() {}, setPointerCapture(id) { this.captured = id },
    })
  })
  document.querySelectorAll = selector => {
    if (selector === '#motionHint button') return buttons
    const key = selector.match(/^#motionHint (?:button)?\[data-(move|act)\]$/)?.[1]
    assert.ok(key, selector)
    return buttons.filter(b => b.dataset[key])
  }
  const events = main.slice(main.indexOf('function toggleMotion('), main.indexOf('// 語言'))
  const visibility = main.slice(main.indexOf("document.addEventListener('visibilitychange'"), main.indexOf('// 開發用'))
  runInNewContext(events + visibility, {
    document, motion, params: { pose: 'stand' }, $: id => id === 'btnMotion' && toggle,
    addEventListener: win.addEventListener.bind(win),
  })
  const emit = (target, type, props) => target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props))
  const press = (name, type, pointerId, button = 0) => {
    const target = buttons.find(b => (b.dataset.move ?? b.dataset.act) === name)
    assert.ok(target, '缺少按鈕 ' + name)
    emit(target, type, { pointerId, button })
    return target
  }
  const tick = (frames = 60) => {
    for (let i = 0; i < frames; i++) motion.tick(1 / 60)
  }
  emit(toggle, 'click')
  return {
    motion, press, tick,
    key: (code, down) => emit(win, down ? 'keydown' : 'keyup', { code }),
    blur: () => emit(win, 'blur'),
    hide: () => { document.hidden = true; emit(document, 'visibilitychange') },
  }
}

test('窄螢幕與觸控裝置都有方向鍵，長按不用捲動頁面', () => {
  assert.match(hint, /按住箭頭移動/)
  assert.match(hint, /Hold arrows to move/)
  const css = postcss.parse(read('src/style.css'))
  const devices = []
  css.walkRules('#motionHint .move-keys', rule => {
    if (!rule.some(d => d.prop === 'display' && d.value === 'flex')) return
    devices.push(...rule.parent.params.split(/,\s*/))
    const button = rule.parent.nodes.find(r => r.selector === '#motionHint button[data-move]')
    assert.ok(button?.some(d => d.prop === 'touch-action' && d.value === 'none'))
  })
  assert.ok(devices.includes('(max-width: 760px)'))
  assert.ok(devices.includes('(any-pointer: coarse)'))
})

test('四個方向按住會走，放開後停下，隨後的點擊不觸發招式', () => {
  for (const [code, axis, sign] of [
    ['ArrowUp', 'z', -1], ['ArrowDown', 'z', 1], ['ArrowLeft', 'x', -1], ['ArrowRight', 'x', 1],
  ]) {
    const { motion, press, tick } = setup()
    assert.equal(press(code, 'pointerdown', 7).captured, 7, '滑出按鈕仍要收到放開事件')
    tick()
    assert.ok(motion.pos[axis] * sign > 1, code)
    press(code, 'pointerup', 7)
    press(code, 'click', 7)
    assert.equal(motion.action, null)
    tick(120) // 沿用鍵盤的減速
    assert.ok(motion.vel.length() < 0.001)
  }
})

test('雙指斜走不加速，取消一指或失去捕捉只放開該指', () => {
  const { motion, press, tick } = setup()
  press('ArrowUp', 'pointerdown', 4)
  press('ArrowRight', 'pointerdown', 9)
  tick()
  assert.ok(motion.vel.x > 1 && motion.vel.z < -1)
  assert.ok(motion.vel.length() <= 2.4)
  press('ArrowUp', 'pointercancel', 4)
  tick()
  assert.ok(motion.vel.x > 2 && Math.abs(motion.vel.z) < 0.001)
  press('ArrowRight', 'lostpointercapture', 9)
  tick()
  assert.ok(motion.vel.length() < 0.001)
})

test('兩指和實體方向鍵按同方向，分開放手不互相清掉', () => {
  const { motion, press, tick, key } = setup()
  press('ArrowLeft', 'pointerdown', 1)
  press('ArrowLeft', 'pointerdown', 2)
  press('ArrowLeft', 'pointerup', 1)
  key('ArrowLeft', true)
  key('ArrowLeft', false)
  tick()
  assert.ok(motion.vel.x < -2)
  key('ArrowLeft', true)
  press('ArrowLeft', 'pointerup', 2)
  tick()
  assert.ok(motion.vel.x < -2)
  key('ArrowLeft', false)
  tick()
  assert.ok(motion.vel.length() < 0.001)
})

test('失焦、隱藏、退出或改選姿勢都不殘留移動輸入', () => {
  for (const stop of [s => s.blur(), s => s.hide(), s => s.key('Escape', true), s => s.motion.selectPose('sit')]) {
    const s = setup()
    s.press('ArrowUp', 'pointerdown', 6)
    s.key('KeyD', true)
    s.tick()
    assert.ok(s.motion.vel.z < -1 && s.motion.vel.x > 1)
    stop(s)
    assert.equal(s.motion.movePointers.size, 0)
    assert.deepEqual(s.motion.keys, {})
    if (!s.motion.on) s.motion.enter('stand')
    s.tick(120)
    assert.ok(s.motion.vel.length() < 0.001)
  }
})

test('移動中仍可跳躍與使用原本的三種招式', () => {
  for (const act of ['nod', 'spin', 'roll']) {
    const { motion, press, tick } = setup()
    press('ArrowDown', 'pointerdown', 3)
    press('jump', 'click', 5)
    press(act, 'click', 8)
    tick(10)
    assert.ok(motion.airborne && motion.vel.z > 0)
    assert.equal(motion.action?.type, act)
  }
})
