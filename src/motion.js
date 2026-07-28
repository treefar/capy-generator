// Motion 模式（實驗性）：WASD 走動、跳躍與動作，玩具會被推開
import * as THREE from 'three'

function lerpAngle(a, b, k) {
  let d = b - a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return a + d * k
}

export class MotionMode {
  constructor({ builder, controls, camera, toybox, onNeedPose }) {
    this.builder = builder
    this.controls = controls
    this.camera = camera
    this.toybox = toybox
    this.onNeedPose = onNeedPose // (poseId) => void，由 main 執行重建
    this.on = false
    this.keys = {}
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
    if (currentPose !== 'stand') this.onNeedPose('stand')
    this.on = true
    this.keys = {}
    this.vel.set(0, 0, 0)
    this.pos.set(0, 0, 0)
    this.yaw = 0
    this.jumpY = 0
    this.jumpV = 0
  }

  exit() {
    if (!this.on) return
    this.on = false
    const g = this.builder.group
    g.position.set(0, this.builder.groundY, 0)
    g.rotation.set(0, 0, 0)
    g.scale.set(1, 1, 1)
    this.controls.target.set(0, 0.9, 0)
    this.toybox.moveCapy(new THREE.Vector3(0, 0, 0), 0)
    if (this.prevPose !== 'stand') this.onNeedPose(this.prevPose)
  }

  setKey(code, down) {
    if (!this.on) return false
    this.keys[code] = down
    if (down && code === 'Space') {
      if (!this.airborne) { this.jumpV = 4.8; this.airborne = true }
      return true
    }
    if (down && (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') && !this.action) {
      const type = { Digit1: 'nod', Digit2: 'spin', Digit3: 'roll' }[code]
      this.action = { type, t: 0, dur: type === 'nod' ? 0.7 : 1.0 }
      return true
    }
    return ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)
  }

  tick(dt) {
    if (!this.on) return
    const k = this.keys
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

    const g = this.builder.group
    const bob = Math.abs(Math.sin(this.phase)) * 0.055 * speedN
    g.position.set(this.pos.x, this.builder.groundY + this.jumpY + bob, this.pos.z)
    g.rotation.set(
      actPitch - speedN * 0.1 + (this.airborne ? -0.18 : 0),
      this.yaw + actYaw,
      actRoll + Math.sin(this.phase) * 0.09 * speedN,
    )
    const sq = 1 - this.squash * 0.14
    g.scale.set(1 + this.squash * 0.08, sq, 1 + this.squash * 0.08)

    this.controls.target.lerp(new THREE.Vector3(this.pos.x, 0.9, this.pos.z), 1 - Math.exp(-4 * dt))
    this.toybox.moveCapy(g.position, this.yaw)
  }
}
