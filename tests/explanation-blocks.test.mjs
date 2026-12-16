import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { explanationBlocks } from '../src/explanation-blocks.js'

test('preserves formulas and incomplete tables as text', () => {
  for (const text of ['驱动力 |Vₘ−Eₙₐ|', '| A | B |\n| --- | --- |', '| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 | 5 |']) {
    assert.deepEqual(explanationBlocks(text), [{ text }])
  }
})

test('preserves text between tables, empty cells and escaped pipes', () => {
  const table = '| A | B | C |\r\n| --- | --- | --- |\r\n| 一 | | a\\|b |'
  const parsed = { header: ['A', 'B', 'C'], rows: [['一', '', 'a|b']] }
  assert.deepEqual(explanationBlocks('前文\n' + table + '\n标题\n' + table + '\n后文'), [
    { text: '前文' }, parsed, { text: '标题' }, parsed, { text: '后文' },
  ])
})

test('renders all 37 four-focus explanation tables with aligned rows', () => {
  const tables = new Map()
  for (const subject of ['physiology', 'biochemistry', 'pathology', 'med', 'surgery']) {
    const file = new URL(`../src/data/${subject}-four-focus-data.json`, import.meta.url)
    for (const group of JSON.parse(readFileSync(file)).groups) {
      const blocks = explanationBlocks(group.stems[0].explanation)
      const list = blocks.filter(block => block.header)
      if (list.length) tables.set(group.id.slice(-5), list)
      for (const block of blocks) {
        if (block.text) assert.doesNotMatch(block.text, /^\s*\|.*\|\s*$| ｜ /m, group.id)
        else {
          assert.ok(block.header.every(Boolean), group.id)
          assert.ok(block.rows.every(row => row.length === block.header.length && row.every(Boolean)), group.id)
        }
      }
    }
  }
  assert.equal(tables.size, 35)
  assert.equal([...tables.values()].flat().length, 37)
  assert.deepEqual(tables.get('2-158').map(table => table.header[0]), ['鉴别点', '病因'])
  assert.deepEqual(tables.get('4-103')[0].rows[0], ['对应节段', 'C5', 'C6', 'C7', 'C8'])
  assert.equal(tables.get('1-068')[0].rows.length, 8)
  assert.equal(tables.get('3-121')[0].rows.length, 3)
})
