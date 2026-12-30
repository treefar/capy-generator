import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { CapyBuilder } from '../src/capyBuilder.js'
import { defaultParams } from '../src/capyParams.js'
import { SHAPE_SLIDERS } from '../src/coats.js'
import { MotionMode } from '../src/motion.js'

// 略過 WebGL 啟動，執行 main.js 原有的重建、滑桿綁定與事件處理。
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8')
const start = main.indexOf('function afterRebuild(')
const end = main.indexOf('function syncGrids(')
assert.ok(start >= 0 && end > start)

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const builder = new CapyBuilder()
  const builds = t.mock.method(builder, 'build')
  const inputs = []
  const document = {
    getElementById: () => ({ appendChild() {} }),
    createElement(tag) {
      if (tag !== 'input') return { append() {} }
      const input = Object.assign(new EventTarget(), { dataset: {} })
      inputs.push(input)
      return input
    },
  }
  const panel = {
    document, builder, params: defaultParams(), setTimeout, clearTimeout,
    MotionMode, controls: {}, camera: {}, toybox: { setCapyCollider() {} },
    SHAPE_SLIDERS, COAT_SLIDERS: [], EYE_SLIDERS: [], tn: name => name.zh,
    COATS: [], POSES: [], ACCESSORIES: [], TOYS: [], PATTERN_TYPES: [],
  }
  runInNewContext(main.slice(start, end), panel)
  panel.renderPanels()
  const slider = inputs.find(input => input.dataset.slider === 'chubby')
  return {
    builder,
    drag(value) {
      slider.value = String(value)
      slider.dispatchEvent(new Event('input'))
    },
    release: () => slider.dispatchEvent(new Event('change')),
    tick: ms => t.mock.timers.tick(ms),
    qualities: () => builds.mock.calls.map(call => call.arguments[1]),
  }
}

test('快速放開體型滑桿後，畫面和匯出模型都保留放開時的高品質網格', t => {
  const { builder, drag, release, tick, qualities } = setup(t)
  drag(0.8)
  tick(69)
  release()
  assert.deepEqual(qualities(), ['high'])
  const vertices = builder.bodyMesh.geometry.attributes.position.count
  tick(70)
  assert.equal(builder.bodyMesh.geometry.attributes.position.count, vertices)
  assert.equal(builder.toExportGroup().getObjectByName('body').geometry.attributes.position.count, vertices)
  assert.deepEqual(qualities(), ['high'])
})

test('快速放開後再拖曳，仍會在第 70 毫秒預覽最新體型，放開後維持高品質', t => {
  const { builder, drag, release, tick, qualities } = setup(t)
  drag(0.4)
  release()
  tick(20)
  drag(0.6)
  tick(69)
  drag(0.7)
  assert.deepEqual(qualities(), ['high'])
  tick(1)
  assert.deepEqual(qualities(), ['high', 'low'])
  assert.equal(builder.params.shape.chubby, 0.7)
  release()
  tick(70)
  assert.deepEqual(qualities(), ['high', 'low', 'high'])
})
