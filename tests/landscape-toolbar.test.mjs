import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import postcss from 'postcss'

const css = postcss.parse(readFileSync(new URL('../src/style.css', import.meta.url), 'utf8'))
const px = parseFloat

// 只解讀本頁用的媒體條件與選擇器，不模擬瀏覽器的排版。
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
  return selector => styles.get(selector) ?? {}
}

test('橫拿觸控螢幕：工具列在上一列，面板在下一列，不會疊到天氣按鈕', () => {
  for (const [width, height] of [[800, 360], [761, 360], [800, 500]]) {
    const style = stylesAt(width, height)
    const app = style('#app')
    const bar = style('.topbar')
    const panel = style('#panels')
    const label = width + '×' + height
    assert.equal(app.display, 'grid', label)
    assert.match(app['grid-template-rows'], /^auto\s/, label + ' 首列要由工具列實際高度撐開')
    // 要保留定位，否則全螢幕的 3D 畫布會蓋住工具列與面板。
    assert.equal(bar.position, 'relative', label)
    assert.equal(panel.position, 'relative', label)
    assert.equal(bar.inset, 'auto', label)
    assert.equal(panel.inset, 'auto', label)
    assert.equal(bar['grid-row'], '1', label)
    assert.equal(panel['grid-row'], '2', label)
    assert.equal(panel['grid-column'], '2', label)
    assert.equal(panel['overflow-y'], 'auto', label + ' 面板仍要能捲動')
    assert.equal(panel['min-height'], '0', label + ' 面板要能被壓矮才捲得動')
    // 面板底部留給收藏資訊：不小於原本的 52px。
    assert.ok(px(panel['margin-bottom']) >= 52, label + ' 面板底部要留空間給收藏資訊')
    assert.equal(panel.width, '268px', label + ' 面板寬度要和右欄一致')
  }
})

test('較高的觸控畫面、一般桌面與窄版維持原本的配置', () => {
  for (const style of [stylesAt(800, 501), stylesAt(800, 360, false)]) {
    assert.notEqual(style('#app').display, 'grid')
    assert.equal(style('.topbar').position, 'absolute')
    assert.equal(style('#panels').position, 'absolute')
  }
  const narrow = stylesAt(760, 360)
  assert.ok(narrow('#app')['grid-template-areas'].includes('"tools"'))
  assert.equal(narrow('#panels')['grid-area'], 'panels')
})
