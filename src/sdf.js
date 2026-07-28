// SDF 基元、平滑布林運算與 Surface Nets 網格化
// 座標系：Y 向上、+Z 為水豚面向

// ---------- 基元（回傳 (x,y,z)=>距離 的閉包） ----------

export function sphere(cx, cy, cz, r) {
  return (x, y, z) => {
    const dx = x - cx, dy = y - cy, dz = z - cz
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - r
  }
}

export function ellipsoid(cx, cy, cz, rx, ry, rz) {
  return (x, y, z) => {
    const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz
    const k0 = Math.sqrt(px * px + py * py + pz * pz)
    if (k0 === 0) return -Math.min(rx, ry, rz)
    const qx = px / rx, qy = py / ry, qz = pz / rz
    const k1 = Math.sqrt(qx * qx + qy * qy + qz * qz)
    return (k0 * (k0 - 1)) / k1
  }
}

export function roundBox(cx, cy, cz, bx, by, bz, r) {
  return (x, y, z) => {
    const qx = Math.abs(x - cx) - bx
    const qy = Math.abs(y - cy) - by
    const qz = Math.abs(z - cz) - bz
    const mx = Math.max(qx, 0), my = Math.max(qy, 0), mz = Math.max(qz, 0)
    return Math.sqrt(mx * mx + my * my + mz * mz) + Math.min(Math.max(qx, qy, qz), 0) - r
  }
}

// 線段膠囊：a → b、半徑可沿線段漸變（ra → rb）
export function capsule(ax, ay, az, bx, by, bz, ra, rb = ra) {
  const abx = bx - ax, aby = by - ay, abz = bz - az
  const abLen2 = abx * abx + aby * aby + abz * abz || 1e-9
  return (x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az
    let t = (px * abx + py * aby + pz * abz) / abLen2
    t = Math.max(0, Math.min(1, t))
    const dx = px - abx * t, dy = py - aby * t, dz = pz - abz * t
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * t)
  }
}

// 以樞紐點旋轉基元（先繞 X 再繞 Y 再繞 Z；取樣點做反向旋轉）
export function rotated(prim, px, py, pz, rx = 0, ry = 0, rz = 0) {
  const cxr = Math.cos(-rx), sxr = Math.sin(-rx)
  const cyr = Math.cos(-ry), syr = Math.sin(-ry)
  const czr = Math.cos(-rz), szr = Math.sin(-rz)
  return (x, y, z) => {
    let ox = x - px, oy = y - py, oz = z - pz
    // 反向 Z
    let tx = ox * czr - oy * szr, ty = ox * szr + oy * czr
    ox = tx; oy = ty
    // 反向 Y
    tx = ox * cyr + oz * syr; const tz = -ox * syr + oz * cyr
    ox = tx; oz = tz
    // 反向 X
    ty = oy * cxr - oz * sxr; const tz2 = oy * sxr + oz * cxr
    oy = ty; oz = tz2
    return prim(ox + px, oy + py, oz + pz)
  }
}

// ---------- 平滑布林 ----------

export function smin(a, b, k) {
  if (k <= 0) return Math.min(a, b)
  const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (b - a) / k))
  return b + (a - b) * h - k * h * (1 - h)
}

export function smax(a, b, k) {
  return -smin(-a, -b, k)
}

// ---------- Surface Nets ----------
// field: (x,y,z)=>d，bounds: {min:[x,y,z], max:[x,y,z]}，res: 最長邊的格子數
// 回傳 { positions: Float32Array, normals: Float32Array, indices: Uint32Array }
export function surfaceNets(field, bounds, res) {
  const [minX, minY, minZ] = bounds.min
  const [maxX, maxY, maxZ] = bounds.max
  const ext = [maxX - minX, maxY - minY, maxZ - minZ]
  const cell = Math.max(ext[0], ext[1], ext[2]) / res
  const nx = Math.max(2, Math.ceil(ext[0] / cell))
  const ny = Math.max(2, Math.ceil(ext[1] / cell))
  const nz = Math.max(2, Math.ceil(ext[2] / cell))
  const sx = ext[0] / nx, sy = ext[1] / ny, sz = ext[2] / nz

  // 取樣格點 (nx+1)(ny+1)(nz+1)
  const gx = nx + 1, gy = ny + 1, gz = nz + 1
  const grid = new Float32Array(gx * gy * gz)
  let idx = 0
  for (let k = 0; k < gz; k++) {
    const z = minZ + k * sz
    for (let j = 0; j < gy; j++) {
      const y = minY + j * sy
      for (let i = 0; i < gx; i++) {
        grid[idx++] = field(minX + i * sx, y, z)
      }
    }
  }
  const G = (i, j, k) => grid[i + gx * (j + gy * k)]

  // 每個 cell 的頂點：交叉邊零點平均
  const cellVert = new Int32Array(nx * ny * nz).fill(-1)
  const CV = (i, j, k) => cellVert[i + nx * (j + ny * k)]
  const positions = []
  const cornerOfs = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
    [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
  ]
  // 12 條邊（以角落索引對表示）
  const edges = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ]

  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const s = new Float64Array(8)
        let mask = 0
        for (let c = 0; c < 8; c++) {
          const o = cornerOfs[c]
          const v = G(i + o[0], j + o[1], k + o[2])
          s[c] = v
          if (v < 0) mask |= 1 << c
        }
        if (mask === 0 || mask === 255) continue
        // 交叉邊的零點平均
        let px = 0, py = 0, pz = 0, cnt = 0
        for (const [a, b] of edges) {
          const va = s[a], vb = s[b]
          if ((va < 0) === (vb < 0)) continue
          const t = va / (va - vb)
          const oa = cornerOfs[a], ob = cornerOfs[b]
          px += oa[0] + (ob[0] - oa[0]) * t
          py += oa[1] + (ob[1] - oa[1]) * t
          pz += oa[2] + (ob[2] - oa[2]) * t
          cnt++
        }
        if (!cnt) continue
        cellVert[i + nx * (j + ny * k)] = positions.length / 3
        positions.push(
          minX + (i + px / cnt) * sx,
          minY + (j + py / cnt) * sy,
          minZ + (k + pz / cnt) * sz,
        )
      }
    }
  }

  // 產生面：三個軸向的格點邊，若跨越零則連接圍繞該邊的四個 cell 頂點
  const indices = []
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (flip) indices.push(a, c, b, a, d, c)
    else indices.push(a, b, c, a, c, d)
  }
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const v0 = G(i, j, k)
        // X 方向邊 (i,j,k)-(i+1,j,k)：圍繞 cells (i, j-1..j, k-1..k)
        if (j > 0 && k > 0) {
          const v1 = G(i + 1, j, k)
          if ((v0 < 0) !== (v1 < 0)) {
            quad(CV(i, j, k), CV(i, j - 1, k), CV(i, j - 1, k - 1), CV(i, j, k - 1), v0 >= 0)
          }
        }
        // Y 方向邊：圍繞 cells (i-1..i, j, k-1..k)
        if (i > 0 && k > 0) {
          const v1 = G(i, j + 1, k)
          if ((v0 < 0) !== (v1 < 0)) {
            quad(CV(i, j, k), CV(i, j, k - 1), CV(i - 1, j, k - 1), CV(i - 1, j, k), v0 >= 0)
          }
        }
        // Z 方向邊：圍繞 cells (i-1..i, j-1..j, k)
        if (i > 0 && j > 0) {
          const v1 = G(i, j, k + 1)
          if ((v0 < 0) !== (v1 < 0)) {
            quad(CV(i, j, k), CV(i - 1, j, k), CV(i - 1, j - 1, k), CV(i, j - 1, k), v0 >= 0)
          }
        }
      }
    }
  }

  // 法線：SDF 梯度（中央差分）
  const n = positions.length / 3
  const normals = new Float32Array(positions.length)
  const eps = cell * 0.6
  for (let v = 0; v < n; v++) {
    const x = positions[v * 3], y = positions[v * 3 + 1], z = positions[v * 3 + 2]
    let gxn = field(x + eps, y, z) - field(x - eps, y, z)
    let gyn = field(x, y + eps, z) - field(x, y - eps, z)
    let gzn = field(x, y, z + eps) - field(x, y, z - eps)
    const len = Math.sqrt(gxn * gxn + gyn * gyn + gzn * gzn) || 1
    normals[v * 3] = gxn / len
    normals[v * 3 + 1] = gyn / len
    normals[v * 3 + 2] = gzn / len
  }

  return {
    positions: new Float32Array(positions),
    normals,
    indices: n > 65535 ? new Uint32Array(indices) : new Uint32Array(indices),
  }
}
