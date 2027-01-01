import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Group, PerspectiveCamera, Vector3 } from 'three'
import { MotionMode } from '../src/motion.js'

function setup() {
  const motion = new MotionMode({
    builder: { group: new Group() },
    controls: { target: new Vector3() },
    camera: new PerspectiveCamera(),
    toybox: { moveCapy() {} },
    onNeedPose() {},
  })
  motion.enter('stand')
  return motion
}

test('按住空白鍵落地後不會再跳，放開重按才跳', () => {
  const motion = setup()
  motion.setKey('Space', true, ' ', false)
  assert.equal(motion.airborne, true)
  for (let i = 0; i < 120; i++) motion.tick(1 / 60)
  assert.equal(motion.airborne, false)

  assert.equal(motion.setKey('Space', true, ' ', true), true, '重複事件仍要攔下，避免頁面捲動')
  assert.equal(motion.airborne, false)

  motion.setKey('Space', false)
  motion.setKey('Space', true, ' ', false)
  assert.equal(motion.airborne, true)
})

test('main.js 把重複按鍵旗標傳給 setKey', () => {
  const src = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8')
  assert.match(src, /motion\.setKey\(e\.code, true, e\.key, e\.repeat\)/)
})
