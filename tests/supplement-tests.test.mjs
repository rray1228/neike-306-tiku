import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { questionBankUrl, scopeTestContent, studyViewUrl, testCollectionForSubject } from '../src/supplement-tests.js'

const directory = new URL('../src/data/', import.meta.url)
const read = name => JSON.parse(readFileSync(new URL(name, directory)))
const catalog = [...read('supplement-tests-catalog.json'), ...read('foundation-mock-exam-catalog.json')]
const original = readdirSync(directory).filter(name => name.endsWith('.json') && name !== 'supplement-tests-catalog.json').flatMap(name => {
  const content = read(name)
  return Array.isArray(content.groups) ? content.groups.map(group => ({ ...group, sourceSubject: name.split('-')[0] })) : []
})

test('test navigation preserves both root hosting and GitHub Pages subdirectories', () => {
  for (const href of ['https://study.example/?subject=physiology', 'https://owner.github.io/neike-306-tiku/?subject=physiology']) {
    const before = new URL(href)
    const tests = new URL(studyViewUrl(href, 'tests'))
    assert.equal(tests.origin, before.origin)
    assert.equal(tests.pathname, before.pathname)
    assert.equal(tests.searchParams.get('subject'), 'physiology')
    assert.equal(tests.searchParams.get('view'), 'tests')
    const bank = new URL(questionBankUrl(`${tests.href}&paper=med-stage-exam`))
    assert.equal(bank.href, href)
  }
  assert.equal(questionBankUrl('https://study.example/tests?paper=med-stage-exam'), 'https://study.example/')
  assert.equal(questionBankUrl('https://owner.github.io/neike-306-tiku/tests?paper=med-stage-exam'), 'https://owner.github.io/neike-306-tiku/')
})

test('every catalog paper references existing questions with exact displayed counts and no duplicated IDs', () => {
  assert.equal(new Set(catalog.map(paper => paper.id)).size, catalog.length)
  for (const paper of catalog) {
    assert.equal(new Set(paper.groupIds).size, paper.groupIds.length)
    const groups = paper.groupIds.map(id => original.find(group => group.id === id && group.sourceSubject === paper.subject))
    assert.ok(groups.every(Boolean), paper.id)
    assert.equal(groups.length, paper.groupCount, paper.id)
    assert.equal(groups.reduce((sum, group) => sum + group.stems.length, 0), paper.stemCount, paper.id)
  }
})

test('the supplementary entrance combines sources within each subject and preserves their system and chapter assignments', () => {
  for (const subject of new Set(catalog.map(paper => paper.subject))) {
    const papers = catalog.filter(paper => paper.subject === subject)
    const collection = testCollectionForSubject(catalog, subject)
    const sourceGroups = original.filter(group => group.sourceSubject === subject)
    const scoped = scopeTestContent({ groups: sourceGroups, meta: {} }, collection)
    assert.equal(scoped.groups.length, papers.reduce((sum, paper) => sum + paper.groupCount, 0))
    for (const group of scoped.groups) {
      assert.ok(group.topic)
      assert.equal(group, sourceGroups.find(source => source.id === group.id))
      assert.deepEqual(group.lectureIds, sourceGroups.find(source => source.id === group.id).lectureIds)
    }
    assert.deepEqual(scoped.topics, ['全部', ...new Set(scoped.groups.map(group => group.topic))])
  }
})

test('the original entrance is unchanged and test scope retains object identity, answer revisions and evidence', () => {
  const group = { id: 'shared', topic: '循环', answerRevision: 'corrected', stems: [{ answer: ['B'] }], lectureEvidence: { page: 10 } }
  const content = { groups: [group, { id: 'other', topic: '消化', stems: [] }], pages: [{ page: 10 }], meta: {}, topics: ['循环', '消化'] }
  assert.equal(scopeTestContent(content, null), content)
  const scoped = scopeTestContent(content, { groupIds: ['shared'], title: '测试卷' })
  assert.deepEqual(scoped.groups, [group])
  assert.equal(scoped.groups[0], group)
  assert.equal(scoped.pages, content.pages)
  assert.equal(scoped.groups[0].answerRevision, 'corrected')
  assert.deepEqual(scoped.topics, ['全部', '循环'])
  assert.equal(content.groups.length, 2)
})

test('every imported homework, practitioner, exam and other supplemental source is included', () => {
  for (const name of readdirSync(directory).filter(name => name.endsWith('.json') && name !== 'supplement-tests-catalog.json')) {
    const data = read(name)
    if (!Array.isArray(data.groups)) continue
    const subject = name.split('-')[0]
    const collection = testCollectionForSubject(catalog, subject)
    const expected = data.groups.filter(group => group.supplement || subject === 'politics' || name === 'physiology-endocrine-summary-data.json')
    const registered = new Set(catalog.filter(source => source.subject === subject).flatMap(source => source.groupIds))
    for (const group of expected) assert.ok(registered.has(group.id), `${name}: missing ${group.id}`)
    assert.deepEqual(scopeTestContent({ groups: data.groups, meta: {} }, collection).groups, expected, name)
  }
})

test('new explicitly supplemental questions appear without requiring a manual ID list', () => {
  const group = { id: 'future-homework', supplement: true, topic: '呼吸', stems: [] }
  const collection = testCollectionForSubject(catalog, 'med')
  assert.deepEqual(scopeTestContent({ groups: [group], meta: {} }, collection).groups, [group])
})

test('easy review stays in supplementary tests and every question has a valid answer or a review flag, explanation and collection page', () => {
  const expected = { med: 21, pathology: 45, surgery: 20, physiology: 38, biochemistry: 64 }
  for (const [subject, count] of Object.entries(expected)) {
    const paper = catalog.find(item => item.id === `${subject}-easy-review-2027`)
    assert.equal(paper.category, '易错小结（真题）')
    const content = read(paper.sourceFile)
    assert.equal(paper.stemCount, count)
    assert.equal(scopeTestContent(content, null).groups.length, 0)
    assert.equal(scopeTestContent(content, paper).groups.length, count)
    for (const group of content.groups) {
      assert.ok(group.supplementOnly && group.supplement)
      assert.match(group.sourceQuestion, /^\d{4}N\d+$/)
      for (const stem of group.stems) {
        assert.ok(stem.explanation.length >= 20)
        assert.ok(stem.answer.length || stem.answerState === '待原题页核对')
        assert.ok(stem.answer.every(key => group.options.some(option => option.key === key)))
      }
      assert.ok(group.lectureEvidencePages.length > 0)
      for (const page of group.lectureEvidencePages) {
        assert.match(page.sourceFile, /^27.*合集.*\.pdf$/)
        assert.equal(page.pageLabel, `合集 PDF 第 ${page.page} 页`)
        const file = readFileSync(new URL(`../public/${page.image}`, import.meta.url))
        assert.equal(file.toString('ascii', 4, 12), 'ftypavif', page.image)
      }
    }
  }
})

test('四套卷重点 combines five subjects, only marked questions in I–III, and all non-humanities questions in IV', () => {
  const counts = { physiology: 57, biochemistry: 54, pathology: 44, med: 99, surgery: 96 }
  const papers = catalog.filter(paper => paper.category === '四套卷重点')
  assert.equal(papers.length, 5)
  const questions = new Map()
  for (const paper of papers) {
    const content = read(paper.sourceFile)
    assert.equal(paper.stemCount, counts[paper.subject])
    assert.equal(scopeTestContent(content, null).groups.length, 0)
    for (const group of content.groups) {
      const [, volume, number] = group.id.match(/-four-focus-([1-4])-(\d{3})$/)
      const id = volume + '-' + Number(number)
      assert.ok(!questions.has(id))
      const [stem] = group.stems
      assert.ok(group.supplement && group.showOptionText && stem.text && stem.explanation)
      assert.deepEqual(group.options.map(o => o.key), ['A', 'B', 'C', 'D'])
      assert.ok(group.options.every(o => o.label.trim()))
      assert.match(stem.answer.join(''), /^[A-D]+$/)
      assert.equal(stem.answer.length > 1, Number(number) >= 136)
      assert.equal(Boolean(stem.reviewFocus), volume !== '4')
      if (Number(number) >= 68 && Number(number) <= 107) assert.ok(group.promptContext)
      questions.set(id, stem)
    }
  }
  assert.deepEqual(['1', '2', '3', '4'].map(v => [...questions.keys()].filter(id => id.startsWith(v + '-')).length), [58, 86, 49, 157])
  for (let n = 1; n <= 165; n++) assert.equal(questions.has('4-' + n), n < 108 || n > 115)
  for (const id of ['2-121', '2-122', '2-123', '3-97', '3-158', '3-159']) assert.ok(!questions.has(id))
  assert.deepEqual(questions.get('1-1').answer, ['B'])
  assert.match(questions.get('1-1').reviewFocus, /B、D/)
  assert.match(questions.get('3-84').reviewFocus, /120、1/)
  assert.deepEqual(questions.get('4-104').answer, ['B'])
  assert.match(questions.get('4-104').explanation, /选 B（肋间肌瘫痪）/)
})

test('四套卷重点 links every question to annotated lecture pages and uses the selected editions', () => {
  const images = new Set()
  const editions = {
    physiology: '27跟课生理合集【带导图】.pdf',
    biochemistry: '【精编版】生化合集.pdf',
    pathology: '27病理精编版合集【不带导图】.pdf',
    med: '27跟课版内科合集【不带导图】.pdf',
    surgery: '27 外科跟课合集【带导图】.pdf',
  }
  for (const paper of catalog.filter(paper => paper.category === '四套卷重点')) {
    for (const group of read(paper.sourceFile).groups) {
      const pages = group.lectureEvidencePages
      assert.ok(pages.length > 0, group.id)
      assert.deepEqual(group.lectureEvidence, pages[0])
      assert.equal(new Set(pages.map(page => page.image)).size, pages.length)
      for (const page of pages) {
        const [, subject, index] = page.image.match(/^site-assets\/four-focus\/([a-z]+)-(\d{3})\.avif$/)
        assert.ok(editions[subject])
        assert.equal(page.sourceFile, editions[subject])
        assert.equal(page.page, Number(index))
        if (images.has(page.image)) continue
        const file = readFileSync(new URL(`../public/${page.image}`, import.meta.url))
        assert.equal(file.toString('ascii', 4, 12), 'ftypavif', page.image)
        images.add(page.image)
      }
    }
  }
  assert.equal(images.size, readdirSync(new URL('../public/site-assets/four-focus/', import.meta.url)).filter(name => name.endsWith('.avif')).length)
})
