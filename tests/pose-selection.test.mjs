import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3 } from 'three'
import { POSES } from '../src/coats.js'
import { MotionMode } from '../src/motion.js'

function setup(pose) {
  const params = { pose }
  const buttons = POSES.map(({ id }) => ({ id, on: id === pose }))
  const builds = []
  const motion = new MotionMode({
    builder: { group: new Group() },
    controls: { target: new Vector3() },
    toybox: { moveCapy() {} },
    onNeedPose(id) {
      params.pose = id
      builds.push({ pose: id, moving: motion.on })
      for (const button of buttons) button.on = button.id === params.pose
    },
  })
  const selected = () => buttons.filter(b => b.on).map(b => b.id)
  return { motion, params, builds, selected }
}

test('站立進入動作模式後選泡溫泉，退出後只套用泡溫泉並選中對應按鈕', () => {
  const { motion, params, builds, selected } = setup('stand')
  motion.enter(params.pose)
  assert.equal(params.pose, 'motion')
  assert.deepEqual(selected(), [])

  motion.exit('onsen')
  assert.equal(motion.on, false)
  assert.equal(params.pose, 'onsen')
  assert.deepEqual(selected(), ['onsen'])
  assert.deepEqual(builds.slice(1), [{ pose: 'onsen', moving: false }])
})

test('單純退出動作模式時恢復進入前的姿勢及選取狀態', () => {
  const { motion, params, selected } = setup('sit')
  motion.enter(params.pose)
  motion.exit()
  assert.equal(motion.on, false)
  assert.equal(params.pose, 'sit')
  assert.deepEqual(selected(), ['sit'])
})

test('姿勢按鈕在兩種模式都可切換，再次進出動作模式仍保留最新選擇', () => {
  const { motion, params, builds, selected } = setup('loaf')
  motion.selectPose('stand')
  assert.deepEqual(selected(), ['stand'])
  motion.enter(params.pose)
  motion.selectPose('onsen')
  assert.equal(motion.on, false)
  assert.equal(params.pose, 'onsen')
  assert.deepEqual(selected(), ['onsen'])
  assert.deepEqual(builds, [
    { pose: 'stand', moving: false },
    { pose: 'motion', moving: true },
    { pose: 'onsen', moving: false },
  ])

  motion.enter(params.pose)
  motion.exit()
  assert.deepEqual(selected(), ['onsen'])
})
