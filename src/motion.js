// Motion 模式（實驗性）：WASD 走動、對角小跑步態、跳躍與動作，玩具會被推開
import * as THREE from 'three'

function lerpAngle(a, b, k) {
  let d = b - a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return a + d * k
}

const DIGIT_ACT = { 1: 'nod', 2: 'spin', 3: 'roll' }
const DIGIT_CODE = { Digit1: 1, Digit2: 2, Digit3: 3, Numpad1: 1, Numpad2: 2, Numpad3: 3 }
const MOVE_CODES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']

export class MotionMode {
  constructor({ builder, controls, camera, toybox, onNeedPose }) {
    this.builder = builder
    this.controls = controls
    this.camera = camera
    this.toybox = toybox
    this.onNeedPose = onNeedPose // (poseId) => void，由 main 執行重建
    this.on = false
    this.keys = {}
    this.movePointers = new Map()
    this.vel = new THREE.Vector3()
    this.pos = new THREE.Vector3()
    this.yaw = 0
    this.phase = 0
    this.jumpY = 0
    this.jumpV = 0
    this.airborne = false
    this.squash = 0
    this.action = null
    this.prevPose = 'stand'
  }

  enter(currentPose) {
    if (this.on) return
    this.prevPose = currentPose
    this.on = true
    this.onNeedPose('motion') // 換成獨立腿的 rig 版本
    this.releaseKeys()
    this.vel.set(0, 0, 0)
    this.pos.set(0, 0, 0)
    this.yaw = 0
    this.jumpY = 0
    this.jumpV = 0
    this.airborne = false
    this.action = null
  }

  selectPose(pose) {
    if (this.on) this.exit(pose)
    else this.onNeedPose(pose)
  }

  // 只有單純退出才恢復原姿勢，選新姿勢時直接重建一次。
  exit(nextPose = this.prevPose) {
    if (!this.on) return
    this.on = false
    this.releaseKeys()
    const g = this.builder.group
    g.position.set(0, 0, 0)
    g.rotation.set(0, 0, 0)
    g.scale.set(1, 1, 1)
    this.controls.target.set(0, 0.9, 0)
    this.toybox.moveCapy(new THREE.Vector3(0, 0, 0), 0)
    this.onNeedPose(nextPose)
  }

  jump() {
    if (!this.on || this.airborne) return
    this.jumpV = 4.8
    this.airborne = true
  }

  doAction(type) {
    if (!this.on || this.action) return
    this.action = { type, t: 0, dur: type === 'nod' ? 0.7 : 1.0 }
  }

  setMovePointer(pointerId, code) {
    if (code === null) this.movePointers.delete(pointerId)
    else if (this.on && MOVE_CODES.includes(code)) this.movePointers.set(pointerId, code)
  }

  releaseKeys() {
    this.keys = {}
    this.movePointers.clear()
  }

  // key 參數為 e.key（輸入法/數字鍵盤下 e.code 可能被吃掉時的備援）
  setKey(code, down, key, repeat = false) {
    if (!this.on) return false
    this.keys[code] = down
    if (down && (code === 'Space' || key === ' ')) {
      if (!repeat) this.jump() // 按住空白鍵只跳一次
      return true
    }
    const digit = DIGIT_CODE[code] ?? ({ 1: 1, 2: 2, 3: 3 })[key]
    if (down && digit) {
      this.doAction(DIGIT_ACT[digit])
      return true
    }
    return MOVE_CODES.includes(code)
  }

  tick(dt) {
    if (!this.on) return
    // 只在讀取時合併，放開任一指不會蓋掉同方向的另一指或實體鍵。
    const k = this.movePointers.size ? { ...this.keys } : this.keys
    for (const code of this.movePointers.values()) k[code] = true
    const fwdIn = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0)
    const rightIn = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0)

    const fwd = this.camera.getWorldDirection(new THREE.Vector3())
    fwd.y = 0; fwd.normalize()
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0))
    const target = new THREE.Vector3()
      .addScaledVector(fwd, fwdIn)
      .addScaledVector(right, rightIn)
    if (target.lengthSq() > 0) target.normalize().multiplyScalar(2.4)
    this.vel.lerp(target, 1 - Math.exp(-8 * dt))
    this.pos.addScaledVector(this.vel, dt)
    if (this.pos.length() > 12) this.pos.setLength(12)

    const speedN = Math.min(1, this.vel.length() / 2.4)
    if (speedN > 0.04) {
      this.yaw = lerpAngle(this.yaw, Math.atan2(this.vel.x, this.vel.z), 1 - Math.exp(-9 * dt))
    }
    this.phase += dt * (3.5 + speedN * 9.5)

    // 跳躍
    if (this.airborne) {
      this.jumpV -= 13.5 * dt
      this.jumpY += this.jumpV * dt
      if (this.jumpY <= 0) {
        this.jumpY = 0
        this.airborne = false
        this.squash = 1
      }
    }
    this.squash = Math.max(0, this.squash - dt * 5)

    // 動作
    let actPitch = 0, actYaw = 0, actRoll = 0
    if (this.action) {
      this.action.t += dt
      const kk = Math.min(1, this.action.t / this.action.dur)
      if (this.action.type === 'nod') actPitch = Math.sin(kk * Math.PI) * 0.45
      if (this.action.type === 'spin') actYaw = kk * Math.PI * 2
      if (this.action.type === 'roll') actRoll = kk * Math.PI * 2
      if (kk >= 1) this.action = null
    }

    // 對角小跑步態：FL+RR 一組、FR+RL 一組；空中則前腿前伸後腿後蹬
    const legs = this.builder.motionLegs
    if (legs) {
      for (let i = 0; i < legs.length; i++) {
        const p = legs[i]
        const pair = (i === 0 || i === 3) ? 0 : Math.PI
        let targetRot
        if (this.airborne) targetRot = p.userData.front ? -0.55 : 0.6
        else targetRot = Math.sin(this.phase + pair) * 0.62 * speedN
        p.rotation.x += (targetRot - p.rotation.x) * Math.min(1, dt * 16)
      }
    }

    const g = this.builder.group
    const bob = Math.abs(Math.sin(this.phase)) * 0.05 * speedN
    g.position.set(this.pos.x, this.builder.groundY + this.jumpY + bob, this.pos.z)
    g.rotation.set(
      actPitch - speedN * 0.08 + (this.airborne ? -0.18 : 0),
      this.yaw + actYaw,
      actRoll + Math.sin(this.phase) * 0.05 * speedN,
    )
    const sq = 1 - this.squash * 0.14
    g.scale.set(1 + this.squash * 0.08, sq, 1 + this.squash * 0.08)

    this.controls.target.lerp(new THREE.Vector3(this.pos.x, 0.9, this.pos.z), 1 - Math.exp(-4 * dt))
    this.toybox.moveCapy(g.position, this.yaw)
  }
}
