import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import postcss from 'postcss'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const css = postcss.parse(read('src/style.css'))
const footer = read('index.html').match(/<footer id="meta">([\s\S]*?)<\/footer>/)[1]
const px = parseFloat

// 只解讀本頁用的媒體條件及指定選擇器，不模擬瀏覽器的字型量測。
function stylesAt(width, height, touch = true) {
  function matches(condition) {
    const [, feature, value] = condition.match(/^\(([^:]+):\s*([^)]+)\)$/)
    if (feature === 'min-width') return width >= px(value)
    if (feature === 'max-width') return width <= px(value)
    if (feature === 'max-height') return height <= px(value)
    return (feature === 'any-pointer' || feature === 'pointer') && value === 'coarse' && touch
  }
  const styles = new Map()
  css.walkRules(rule => {
    if (rule.parent.name === 'media' &&
        !rule.parent.params.split(/,\s*/).some(q => q.split(/\s+and\s+/).every(matches))) return
    for (const selector of rule.selectors) {
      const style = styles.get(selector) ?? {}
      rule.walkDecls(({ prop, value }) => { style[prop] = value })
      styles.set(selector, style)
    }
  })
  return selector => styles.get(selector)
}

test('橫拿觸控螢幕的收藏資訊留在右側面板下方，不壓到中央動作鍵', () => {
  for (const [width, height] of [[800, 360], [761, 360], [800, 499], [800, 500]]) {
    const style = stylesAt(width, height)
    const meta = style('#meta')
    const panel = style('#panels')
    const hint = style('#motionHint')
    const label = width + '×' + height
    assert.equal(style('#motionHint .move-keys').display, 'flex')
    assert.equal(meta.left, 'auto', label + ' 收藏資訊仍在中央動作列的位置')
    assert.equal(meta.transform, 'none')
    assert.equal(meta.right, panel.right)
    assert.equal(meta.width, panel.width)
    const gap = px(hint.right) - px(meta.right) - px(meta.width)
    assert.ok(gap > 0, label + ' 收藏資訊與動作列須左右分開')

    // 兩列均為單行，稀有度徽章另有上下內距。
    assert.equal(meta.display, 'grid')
    assert.equal(meta['grid-template-columns'], 'repeat(2, 1fr)')
    assert.equal(meta['white-space'], 'nowrap')
    const rows = Math.ceil(footer.match(/<span\b/g).length / 2)
    const heightUsed = rows * px(meta['line-height']) + (rows - 1) * px(meta.gap)
      + 2 * px(meta['padding-block']) + 2 * px(style('#meta .badge').padding)
    assert.ok(px(meta.bottom) >= 0 && px(meta.bottom) + heightUsed < px(panel.bottom),
      label + ' 收藏資訊要完整放在面板與畫面底部之間')
  }
})

test('窄版仍獨立占一列，較高的觸控畫面與一般桌面仍置中', () => {
  const narrow = stylesAt(760, 360)('#meta')
  assert.equal(narrow.position, 'static')
  assert.equal(narrow['grid-area'], 'meta')
  for (const style of [stylesAt(800, 501), stylesAt(800, 360, false)]) {
    assert.equal(style('#meta').left, '50%')
    assert.equal(style('#meta').transform, 'translateX(-50%)')
    assert.equal(style('#meta').display, 'flex')
  }
})
