// Invoked in smoke-interface's network-blocked renderer after fixture login.
module.exports = async function exerciseBank() {
  const find = (s) => document.querySelector(s)
  const all = (s) => [...document.querySelectorAll(s)]
  const assert = (v, msg) => {
    if (!v) throw Error(msg)
  }
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const wait = async (test) => {
    for (let i = 0; i < 220; i++) {
      if (test()) return
      await delay(35)
    }
    throw Error('Timeout ' + test)
  }
  const click = async (s) => {
    assert(find(s) && !find(s).disabled, 'Button disabled or missing ' + s)
    find(s).click()
    await delay(60)
  }
  const set = async (selector, value) => {
    const node = find(selector)
    node.value = value
    node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    await delay(50)
  }
  let submitted = 0
  const calls = []
  window.fetch = async (url, options) => {
    const action = url.split('/').pop(),
      params = JSON.parse(options.body)
    calls.push({ action, params })
    if (action === 'bankTypes')
      return Response.json(['数组', '排序', ...Array.from({ length: 180 }, (_, i) => '专项 ' + i)])
    if (action === 'bank') {
      const items = [18, 44, 84, null].map((rate, i) => {
        const id = String(3000 + 4 * params.page + i)
        return {
          cid: 'bank',
          pid: 'id' + id,
          id,
          title: '示例题 ' + id,
          rate,
          tags: [i % 2 ? '排序' : '数组'],
          status: i === 2 ? 'failed' : 'none',
        }
      })
      return Response.json({ items, pages: params.search ? 1 : 2 })
    }
    if (action === 'problem')
      return Response.json({
        title: '示例题 ' + params.pid.slice(2),
        sections: [{ name: '描述', md: '测试内容' }],
        examples: [{ input: '1', output: '2' }],
      })
    if (action === 'prepare') return Response.json({ compiler: 'C++ 17' })
    if (action === 'history') return Response.json([])
    if (action === 'submit') {
      assert(params.cid === 'bank' && params.pid === 'id3006', 'Wrong submission target')
      submitted++
      return Response.json({ sid: '1200' })
    }
    if (action === 'result')
      return Response.json({ code: 4, label: '正确', score: 100, done: true, tests: [] })
    throw Error('Unexpected action ' + action)
  }
  await click('.home-nav button:nth-child(3)')
  await wait(() => all('.bank-title').length === 4)
  assert(find('.bank-page .landscape .sail-hit'), 'Missing sail')
  await click('.bank-page .sky-mode button:last-child')
  assert(find('.bank-page .landscape.night'), 'Bank night mode')
  await click('.bank-page .sky-mode button:first-of-type')
  await click('.bank-page .sail-hit')
  await wait(() => find('.bank-page .sail-layer').getContext('2d').getImageData(420, 310, 1, 1).data[3] > 0)
  await click('.type-query input')
  await wait(() => all('#type-options button').length === 183)
  assert(calls.filter((c) => c.action === 'bank').length === 1, 'Must not scan to discover categories')
  await set('.type-query input', '专项 179')
  assert(all('#type-options button').length === 2, 'Filter topics outside the current page')
  await set('.type-query input', '')
  const typeField = find('.type-query input')
  assert(find('#type-options').clientHeight > 0, 'Category menu is not visible')
  for (const key of ['ArrowDown', 'ArrowDown', 'Enter'])
    typeField.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  await delay(60)
  assert(typeField.value === '数组' && find('#type-options').hidden, 'Category keyboard selection')
  await click('.bank-filters [title="清空筛选"]')
  await wait(() => all('.bank-title').length === 4)
  await set('.bank-filters select[aria-label="通过率"]', 'high')
  assert(all('.bank-title').length === 1 && find('.bank-title b').textContent === '3006', 'Rate filter')
  await click('.bank-summary button')
  await wait(() => all('.bank-title').length === 2)
  await click('.bank-filters [title="清空筛选"]')
  assert(all('.bank-title').length === 8, 'Cross-page filters')
  await set('.type-query input', '数组')
  await wait(() => all('.bank-title').length === 2 && calls.some((c) => c.params.search === '数组'))
  await click('.bank-line .fav')
  await click('.bank-line:nth-child(3) .bank-title')
  await wait(() => location.hash === '#/work/bank/id3006' && !!find('.cm-content'))
  assert(find('.cm-content').textContent.includes('#include <bits/stdc++.h>'), 'Incorrect C++ header')
  assert(find('.banner h1').textContent.includes('3006.'), 'Public ID missing from IDE')
  await click('.assignment')
  assert(!find('dialog .rank-link'), 'Contest ranking for a public problem')
  assert(find('.question-row b').textContent === '3004', 'Public problem jump menu')
  await click('.dialog-title button:last-child')
  await click('footer .ts-button')
  await wait(() => find('dialog p')?.textContent.includes('3006'))
  assert(!submitted, 'Submitted without confirmation')
  await click('dialog .actions .primary')
  await wait(() => submitted === 1 && find('.result')?.textContent.includes('正确'))
  await click('header .nav')
  assert(find('.type-query input').value === '数组', 'Lost category on return')
  assert(find('.bank-line:nth-child(3) .bank-status').classList.contains('ac'), 'Lost AC')
  await click('.bank-filters [title="清空筛选"]')
  await wait(() => all('.bank-title').length === 4)
  await click('.bank-pages button:last-child')
  await wait(() => find('.bank-title b').textContent === '3008')
  await set('.bank-query input', 'P7890')
  await click('.bank-jump')
  await wait(() => location.hash === '#/work/bank/id7890')
  assert(!calls.some((c) => c.params.search === 'P7890'), 'Searched by title for a numeric ID')
  await click('.brand')
  await click('.tool-line')
  await wait(() => location.hash === '#/work/local/0')
  assert(
    find('main').classList.contains('only-code') && !find('.paper.panel').offsetWidth,
    'Scratch IDE layout'
  )
  const drop = async (name, content) => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File([content], name, { type: 'text/plain' }))
    window.dispatchEvent(new DragEvent('drop', { dataTransfer, cancelable: true }))
    await delay(110)
  }
  const editorContains = (text) => find('.cm-content')?.textContent.includes(text)
  await click('.brand')
  await drop('first.cpp', 'int first=1;')
  await wait(() => location.hash === '#/work/local/0' && editorContains('int first=1;'))
  await drop('second.cpp', 'int second=2;')
  await wait(() => !!find('.import-warning'))
  await click('dialog .actions .run')
  assert(editorContains('int first=1;'), 'Cancel changed a draft')
  await drop('second.cpp', 'int second=2;')
  await wait(() => !!find('.import-warning'))
  await click('dialog .actions .primary')
  await wait(() => editorContains('int second=2;'))
  await click('.toolbar button.undo')
  assert(
    editorContains('int first=1;'),
    'Undo should restore the previous import, got: ' + find('.cm-content')?.textContent.slice(0, 80)
  )
  await click('.brand')
  await drop('c-only.c', 'int other=3;')
  await wait(() => editorContains('int other=3;'))
  assert(find('select[aria-label="编程语言"]').value === 'c', 'Wrong import language')
  await set('select[aria-label="编程语言"]', 'cpp')
  await wait(() => editorContains('int first=1;'))
  assert(
    submitted === 1 && !calls.some((c) => c.params.cid === 'local'),
    'Local workspace reached school API'
  )
  assert(
    !calls.some((c) => ['progress', 'rankings', 'questions'].includes(c.action)),
    'Bank reached a contest API'
  )
  return 'Bank navigation, filters, mock judge, progress, scratch IDE and safe import passed'
}
