import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Group, PerspectiveCamera, Vector3 } from 'three'
import { MotionMode } from '../src/motion.js'

function setup() {
  const camera = new PerspectiveCamera()
  camera.position.set(0, 2, 5)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld(true)
  const motion = new MotionMode({
    builder: { group: new Group() },
    controls: { target: new Vector3() },
    camera,
    toybox: { moveCapy() {} },
    onNeedPose() {},
  })
  motion.enter('stand')
  return motion
}

test('按住 W 時失焦，releaseKeys 後水豚不會自己繼續往前走', () => {
  const motion = setup()
  motion.setKey('KeyW', true, 'w')
  for (let i = 0; i < 30; i++) motion.tick(1 / 60)
  assert.ok(motion.pos.length() > 0.1, '按住時應該會移動')

  motion.releaseKeys()
  assert.deepEqual(motion.keys, {})
  for (let i = 0; i < 120; i++) motion.tick(1 / 60) // 等速度自然衰減
  const stopped = motion.pos.clone()
  for (let i = 0; i < 60; i++) motion.tick(1 / 60)
  assert.ok(motion.pos.distanceTo(stopped) < 0.01, '清掉按鍵後不應再移動')
})

test('main.js 在視窗失焦與分頁隱藏時呼叫 motion.releaseKeys()', () => {
  const src = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8')
  assert.match(src, /addEventListener\('blur',\s*\(\)\s*=>\s*motion\.releaseKeys\(\)\)/)
  assert.match(src, /addEventListener\('visibilitychange'[\s\S]{0,60}if \(document\.hidden\) \{\s*motion\.releaseKeys\(\)/)
})
