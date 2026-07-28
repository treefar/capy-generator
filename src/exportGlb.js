// GLB 匯出
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'

export function exportGlb(builder, seed) {
  const group = builder.toExportGroup()
  const exporter = new GLTFExporter()
  exporter.parse(
    group,
    (result) => {
      const blob = new Blob([result], { type: 'model/gltf-binary' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `capybara-${seed.toString(16).padStart(8, '0')}.glb`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 3000)
      group.traverse(o => { if (o.geometry) o.geometry.dispose() })
    },
    (err) => console.error('[capy] GLB 匯出失敗', err),
    { binary: true },
  )
}
