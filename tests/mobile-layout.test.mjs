import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import postcss from 'postcss'

const read = name => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8')
const css = postcss.parse(read('style.css'))

// 只檢查本頁的單一選擇器及 max-width 規則，實際字型與觸控仍需在手機驗收。
function rulesAt(width) {
  const rules = new Map()
  css.walkRules(rule => {
    if (rule.parent.type === 'atrule') {
      const max = rule.parent.params.match(/^\(max-width:\s*(\d+)px\)$/)
      if (!max || width > Number(max[1])) return
    }
    for (const selector of rule.selectors) {
      const style = rules.get(selector) ?? {}
      rule.walkDecls(({ prop, value }) => { style[prop] = value })
      rules.set(selector, style)
    }
  })
  return selector => rules.get(selector) ?? {}
}

test('手機的標題、收藏資訊、工具、畫布、主要按鈕、動作提示和面板各占一列', () => {
  const sections = ['.brand', '#meta', '.topbar', '#scene', '.actions', '#motionHint', '#panels']
  for (const width of [360, 320, 359, 361, 759, 760]) {
    const style = rulesAt(width)
    const app = style('#app')
    for (const selector of sections) {
      assert.equal(style(selector).position, 'static', width + 'px ' + selector)
    }
    assert.equal(app.display, 'grid')
    const rows = [...(app['grid-template-areas'] ?? '').matchAll(/["'](\w+)["']/g)].map(m => m[1])
    assert.equal(new Set(rows).size, sections.length)
    assert.deepEqual(rows, sections.map(selector => style(selector)['grid-area']))
    assert.equal(app['overflow-y'], 'auto', '短螢幕可以捲到最後一列')
    assert.equal(style('#panels')['overflow-x'], 'auto')
    assert.equal(style('#cardModal').position, 'fixed', '捲動後開卡片仍以視窗定位')
  }
  const desktop = rulesAt(761)
  for (const selector of sections) assert.equal(desktop(selector).position, 'absolute')
})

test('360px 允許天氣、收藏資訊及動作按鈕換行', () => {
  const style = rulesAt(360)
  for (const selector of ['.topbar', '#weatherGroup', '#meta', '#motionHint']) {
    assert.equal(style(selector)['flex-wrap'], 'wrap', selector)
  }
  for (const selector of ['#meta', '#motionHint']) {
    assert.equal(style(selector)['white-space'], 'normal', selector)
    assert.equal(style(selector).transform, 'none', selector)
  }
  assert.equal(style('.actions')['grid-template-columns'], 'repeat(2, minmax(0, 1fr))')
  assert.equal(style('.actions .row')['grid-column'], '1 / -1')
})

// 只驗證軌道下限與上限的算式，不推估各列文字的實際高度。
test('短螢幕保留畫布高度，高螢幕面板最多占 200px', () => {
  const tracks = rulesAt(360)('#app')['grid-template-rows']
  assert.ok(tracks, '手機版缺少畫布與面板的高度分配規則')
  const sizes = tracks.match(/^auto auto auto minmax\((\d+)px, 1fr\) auto auto min\((\d+)px, (\d+)vh\)$/)
  assert.ok(sizes, tracks)
  const [minimum, maximum, percent] = sizes.slice(1).map(Number)
  const panel = height => Math.min(maximum, height * percent / 100)
  assert.deepEqual([640, 799, 800, 801].map(panel), [160, 199.75, 200, 200])
  const scene = remaining => Math.max(minimum, remaining)
  assert.deepEqual([159, 160, 161].map(scene), [160, 160, 161])
})

test('動作提示開關造成畫布變高或變矮時，相機與繪圖尺寸跟著畫布，且不覆寫排版', () => {
  const main = read('main.js')
  const resize = main.slice(main.indexOf('function applySize()'), main.indexOf("document.addEventListener('visibilitychange'"))
  const canvas = { clientWidth: 360, clientHeight: 280 }
  const camera = { updateProjectionMatrix() {} }
  let target, onResize, size
  runInNewContext(resize, {
    canvas, camera, innerWidth: 360, innerHeight: 640, document: { body: {} },
    renderer: { setSize(...args) { size = args } },
    addEventListener() {},
    ResizeObserver: class {
      constructor(callback) { onResize = callback }
      observe(element) { target = element }
    },
  })
  assert.equal(target, canvas)
  for (const [width, height] of [[360, 280], [360, 205], [360, 280], [0, 0], [1, 1], [2, 2], [1024, 768]]) {
    canvas.clientWidth = width
    canvas.clientHeight = height
    onResize()
    assert.deepEqual(size, [width || 1, height || 1, false])
    assert.equal(camera.aspect, (width || 1) / (height || 1))
  }
})
