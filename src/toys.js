// 玩具物理：cannon-es，可抓取投擲
import * as THREE from 'three'
import * as CANNON from 'cannon-es'
import { toonMat } from './toon.js'

const MAX_TOYS = 26

function buildToyMesh(id) {
  const g = new THREE.Group()
  if (id === 'mikan' || id === 'yuzu') {
    const isYuzu = id === 'yuzu'
    const r = isYuzu ? 0.21 : 0.16
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), toonMat(isYuzu ? '#e5c93e' : '#e8862e'))
    fruit.scale.y = 0.88
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.09, r * 0.11, r * 0.3, 6), toonMat('#7a8a4a'))
    stem.position.y = r * 0.95
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(r * 0.3, 8, 6), toonMat('#6a9a4e'))
    leaf.scale.set(1.6, 0.3, 0.7)
    leaf.position.set(r * 0.3, r * 1.02, 0)
    g.add(fruit, stem, leaf)
    return { mesh: g, radius: r, mass: 0.25 }
  }
  if (id === 'duck') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), toonMat('#f2d24e'))
    body.scale.set(0.95, 0.8, 1.2)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 10), toonMat('#f2d24e'))
    head.position.set(0, 0.17, 0.13)
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.09, 8), toonMat('#e8944a'))
    beak.rotation.x = Math.PI / 2
    beak.position.set(0, 0.16, 0.26)
    const eMat = new THREE.MeshBasicMaterial({ color: '#241812' })
    const e1 = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), eMat)
    e1.position.set(0.07, 0.21, 0.2)
    const e2 = e1.clone(); e2.position.x = -0.07
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), toonMat('#e3bd35'))
    wing.scale.set(0.5, 0.6, 1.1)
    wing.position.set(0.14, 0.02, -0.02)
    const wing2 = wing.clone(); wing2.position.x = -0.14
    g.add(body, head, beak, e1, e2, wing, wing2)
    return { mesh: g, radius: 0.2, mass: 0.18 }
  }
  if (id === 'melon') {
    const flesh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12, 0, Math.PI), toonMat('#e05a5a'))
    flesh.rotation.x = -Math.PI / 2
    const rind = new THREE.Mesh(new THREE.SphereGeometry(0.205, 18, 12, 0, Math.PI), toonMat('#5e9a4e'))
    rind.rotation.x = Math.PI / 2
    rind.scale.z = 0.35
    const seedMat = new THREE.MeshBasicMaterial({ color: '#2e2019' })
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), seedMat)
      const a = (i / 5) * Math.PI * 1.6 + 0.3
      s.position.set(Math.cos(a) * 0.11, 0.19, Math.sin(a) * 0.07)
      s.scale.y = 1.6
      g.add(s)
    }
    g.add(flesh, rind)
    return { mesh: g, radius: 0.2, mass: 0.3 }
  }
  // hay 牧草球
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), toonMat('#c9a84e'))
  const band1 = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.02, 6, 18), toonMat('#a8873a'))
  const band2 = band1.clone()
  band1.rotation.x = Math.PI / 2.3
  band2.rotation.y = 1.1
  g.add(ball, band1, band2)
  return { mesh: g, radius: 0.22, mass: 0.28 }
}

export class ToyBox {
  constructor(scene) {
    this.scene = scene
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) })
    this.world.allowSleep = true
    const groundBody = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() })
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0)
    this.world.addBody(groundBody)

    // 水豚碰撞盒（隨重建更新）
    this.capyBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC })
    this.capyBody.addShape(new CANNON.Box(new CANNON.Vec3(0.5, 0.5, 0.9)))
    this.world.addBody(this.capyBody)

    this.toys = [] // {id, mesh, body, radius}
    this.drag = null
  }

  setCapyCollider(col) {
    if (!col) return
    this.capyBody.shapes = []
    this.capyBody.shapeOffsets = []
    this.capyBody.shapeOrientations = []
    this.capyBody.addShape(new CANNON.Box(new CANNON.Vec3(col.half.x, col.half.y, col.half.z)))
    this.capyBody.position.set(col.center.x, col.center.y, col.center.z)
    this.capyBody.updateBoundingRadius()
    this.capyBody.aabbNeedsUpdate = true
  }

  moveCapy(pos, yaw) {
    this.capyBody.position.x = pos.x
    this.capyBody.position.z = pos.z
    this.capyBody.quaternion.setFromEuler(0, yaw, 0)
  }

  spawn(id, opts = {}) {
    if (this.toys.length >= MAX_TOYS) {
      const oldest = this.toys.find(t => t !== this.drag?.toy)
      if (oldest) this._remove(oldest)
    }
    const { mesh, radius, mass } = buildToyMesh(id)
    mesh.traverse(o => { if (o.isMesh) o.castShadow = true })
    const body = new CANNON.Body({
      mass,
      shape: new CANNON.Sphere(radius),
      linearDamping: 0.25,
      angularDamping: 0.4,
    })
    body.sleepSpeedLimit = 0.35
    body.sleepTimeLimit = 0.8
    const a = Math.random() * Math.PI * 2
    const r = 1.2 + Math.random() * 1.6
    const px = opts.x ?? Math.cos(a) * r
    const pz = opts.z ?? Math.sin(a) * r
    const py = opts.y ?? 2.6 + Math.random() * 1.2
    body.position.set(px, py, pz)
    body.velocity.set((Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 1.2)
    body.angularVelocity.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1)
    this.world.addBody(body)
    this.scene.add(mesh)
    const toy = { id, mesh, body, radius }
    this.toys.push(toy)
    return toy
  }

  _remove(toy) {
    this.world.removeBody(toy.body)
    this.scene.remove(toy.mesh)
    toy.mesh.traverse(o => { if (o.geometry) o.geometry.dispose() })
    this.toys.splice(this.toys.indexOf(toy), 1)
  }

  clear() {
    ;[...this.toys].forEach(t => this._remove(t))
    this.drag = null
  }

  get meshes() { return this.toys.map(t => t.mesh) }

  toyFromObject(obj) {
    let o = obj
    while (o) {
      const toy = this.toys.find(t => t.mesh === o)
      if (toy) return toy
      o = o.parent
    }
    return null
  }

  // 抓取：以速度追蹤目標點（保留物理互動），放開時自然投擲
  startDrag(toy, ray, camera) {
    const grabPoint = toy.body.position.clone()
    const plane = new THREE.Plane()
    const camDir = camera.getWorldDirection(new THREE.Vector3())
    plane.setFromNormalAndCoplanarPoint(camDir, new THREE.Vector3(grabPoint.x, grabPoint.y, grabPoint.z))
    this.drag = { toy, plane, target: new THREE.Vector3(grabPoint.x, grabPoint.y, grabPoint.z) }
    toy.body.wakeUp()
    toy.body.angularVelocity.scale(0.3, toy.body.angularVelocity)
  }

  moveDrag(ray) {
    if (!this.drag) return
    const hit = new THREE.Vector3()
    if (ray.intersectPlane(this.drag.plane, hit)) {
      hit.y = Math.max(0.15, hit.y)
      this.drag.target.copy(hit)
    }
  }

  endDrag() {
    if (!this.drag) return
    const b = this.drag.toy.body
    const cap = 13
    if (b.velocity.length() > cap) b.velocity.scale(cap / b.velocity.length(), b.velocity)
    this.drag = null
  }

  step(dt) {
    if (this.drag) {
      const b = this.drag.toy.body
      const t = this.drag.target
      b.velocity.set((t.x - b.position.x) * 14, (t.y - b.position.y) * 14, (t.z - b.position.z) * 14)
      b.wakeUp()
    }
    this.world.step(1 / 60, dt, 3)
    for (const toy of this.toys) {
      toy.mesh.position.copy(toy.body.position)
      toy.mesh.quaternion.copy(toy.body.quaternion)
    }
    // 掉出場外的回收
    for (const toy of [...this.toys]) {
      if (toy.body.position.y < -4 || toy.body.position.length() > 40) this._remove(toy)
    }
  }
}
