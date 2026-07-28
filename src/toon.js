// 三渲二材質與描邊
import * as THREE from 'three'

let _gradientMap = null

// 4 階色階貼圖（卡通明暗）
export function gradientMap() {
  if (_gradientMap) return _gradientMap
  const data = new Uint8Array([135, 200, 240, 255])
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RedFormat)
  tex.minFilter = THREE.NearestFilter
  tex.magFilter = THREE.NearestFilter
  tex.needsUpdate = true
  _gradientMap = tex
  return tex
}

export function toonMat(color, opts = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...opts })
}

// 描邊：反向殼（沿法線外推、背面渲染）；fuzz > 0 時輪廓帶絨毛抖動
export function outlineMaterial(width = 0.02, color = 0x3a2a1e, fuzz = 0) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uWidth: { value: width },
      uFuzz: { value: fuzz },
      uColor: { value: new THREE.Color(color) },
    },
    vertexShader: /* glsl */`
      uniform float uWidth;
      uniform float uFuzz;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      void main() {
        float w = uWidth + uFuzz * (hash(floor(position * 60.0)) - 0.25);
        vec3 p = position + normal * max(w, 0.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      void main() { gl_FragColor = vec4(uColor, 1.0); }
    `,
  })
}
