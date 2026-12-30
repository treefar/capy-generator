import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import postcss from 'postcss'

const read = name => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8')

test('點標頭只切換該面板的 open，再點一次恢復原狀', () => {
  const main = read('main.js')
  const start = main.indexOf("document.querySelectorAll('.panel-head')")
  const end = main.indexOf("$('btnRandom')", start)
  assert.ok(start >= 0 && end > start)
  const open = [true, false]
  const heads = open.map((_, i) => {
    const head = new EventTarget()
    head.parentElement = { classList: { toggle(name) {
      assert.equal(name, 'open')
      open[i] = !open[i]
    } } }
    return head
  })
  runInNewContext(main.slice(start, end), { document: { querySelectorAll: () => heads } })
  for (const [i, expected] of [[0, [false, false]], [1, [false, true]], [0, [true, true]], [1, [true, false]]]) {
    heads[i].dispatchEvent(new Event('click'))
    assert.deepEqual(open, expected)
  }
})

test('手機與桌面只有展開的面板能顯示內容', () => {
  const css = postcss.parse(read('style.css'))
  const base = new Map()
  // 連同所有媒體查詢一起檢查，避免窄版另行強制展開。
  css.walkDecls('display', decl => {
    const rule = decl.parent
    for (const selector of rule.selectors) {
      if (!selector.endsWith('.panel-body')) continue
      if (rule.parent.type === 'root') base.set(selector, decl.value)
      if (decl.value !== 'none') {
        assert.match(selector, /\.panel\.open\b/, `第 ${decl.source.start.line} 行讓收合的面板仍顯示內容`)
      }
    }
  })
  assert.equal(base.get('.panel-body'), 'none')
  assert.equal(base.get('.panel.open .panel-body'), 'block')
})
