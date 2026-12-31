import test from 'node:test'
import assert from 'node:assert/strict'
import { bankPath, parseBank, parseBankTypes } from '../bridge/bank.mjs'
import { School, submission } from '../bridge/client.mjs'
import { records, target } from '../bridge/parse.mjs'
import { bankStatus, createBankCache, filterBank, parseId, byId } from '../src/problemBank.js'

test('分类目录独立读取，保留来源名称，忽略站外、重复、空白和无效链接', async () => {
  const school = new School()
  school.request = async (path) => {
    assert.equal(path, 'category.php')
    return (
      '<a href="problemset.php?search=C%2B%2B%26DP">别名</a>' +
      '<a href="problemset.php?search=树上倍增">树上倍增</a>'.repeat(2) +
      '<a href="https://example.org/problemset.php?search=other">外部</a>' +
      '<a href="problemset.php?search=%20">空</a><a href="problemset.php?search=X%00Y">空</a>'
    )
  }
  assert.deepEqual(await school.execute('bankTypes', {}), ['C++&DP', '树上倍增'])
  assert.throws(() => parseBankTypes('<p>登录</p>'), /分类目录/)
  const [multiline] = parseBankTypes('<a href="problemset.php?search=DP%0A2024">DP 2024</a>')
  assert.equal(bankPath({ search: multiline }), 'problemset.php?page=1&search=DP%0A2024')
})

test('题号直达、旧列表和评测结果合并时不丢失已知状态', () => {
  assert.equal(bankStatus('ac', 'failed'), 'ac')
  assert.equal(bankStatus('failed', 'ac'), 'ac')
  assert.equal(bankStatus('failed', 'none'), 'failed')
  assert.equal(bankStatus('none', 'unknown'), 'none')
  assert.equal(bankStatus('none', 'pending'), 'pending')
  assert.equal(bankStatus('unknown', 'failed'), 'failed')
  assert.equal(bankStatus(undefined, 'none'), 'none')
})

const row = (id, icon, counts, rate = '', tag = '入门') =>
  '<tr><td><span class="status ' +
  icon +
  '"></span></td><td><b>' +
  id +
  '</b></td>' +
  '<td><a href="problem.php?id=' +
  id +
  '">样题 ' +
  id +
  '</a><span>✦</span><div fd="source"><a href="problemset.php?search=' +
  tag +
  '" title="' +
  tag +
  '">' +
  tag +
  '</a></div></td>' +
  '<td><a href="status.php?problem_id=' +
  id +
  '&amp;jresult=4">' +
  counts +
  '</a></td><td><div aria-valuenow="' +
  rate +
  '"></div></td></tr>'
const mockPage =
  '<table><tr><th>题目编号</th></tr>' +
  row(3333, 'accepted', '12/20', '60', '动态规划') +
  row(3334, 'wrong', '3/10') +
  row(3335, '', '0/0', '0') +
  row(3336, '', '0/10', '0') +
  '<tr><td><a href="problem.php?cid=10&id=3333">比赛</a></td></tr><tr><td><a href="https://example.org/problem.php?id=67">跳转</a></td></tr></table>' +
  '<a href="problemset.php?page=124">末页</a><a href="contest.php?page=780">末页</a>'
test('学校题库格式保留完整分类、原站比例、个人状态与分页', () => {
  const { items, pages } = parseBank(mockPage)
  assert.equal(pages, 124)
  assert.equal(items.length, 4)
  assert.deepEqual(items[0], {
    id: '3333',
    pid: 'id3333',
    cid: 'bank',
    title: '样题 3333',
    tags: ['动态规划'],
    accepted: 12,
    submitted: 20,
    rate: 60,
    status: 'ac',
  })
  assert.deepEqual(
    items.map((x) => x.status),
    ['ac', 'failed', 'none', 'none']
  )
  assert.deepEqual(
    items.map((x) => x.rate),
    [60, 30, null, 0]
  )
  assert.throws(() => parseBank('<html>登录</html>'), /未返回/)
  assert.deepEqual(parseBank('<table><tr><th>题目编号</th></tr></table>'), { items: [], pages: 1 })
})
test('题号直达、类型、通过率边界、空值及状态可组合筛选', () => {
  const { items } = parseBank(mockPage)
  const ids = (opts) => filterBank(items, opts).map((r) => r.id)
  assert.deepEqual(ids({ search: 'P3333' }), ['3333'])
  assert.deepEqual(ids({ search: '样题', tag: '动态', rate: 'high' }), ['3333'])
  assert.deepEqual(ids({ rate: 'mid' }), ['3334'])
  assert.deepEqual(ids({ rate: 'low' }), ['3336'])
  assert.deepEqual(ids({ rate: 'unknown' }), ['3335'])
  assert.deepEqual(ids({ state: 'failed' }), ['3334'])
  assert.deepEqual(ids({ sort: 'rateAsc' }), ['3336', '3334', '3333', '3335'])
  assert.deepEqual(ids({ sort: 'rateDesc' }), ['3333', '3334', '3336', '3335'])
  assert.equal(parseId(' #1234 '), '1234')
  assert.equal(parseId('11&cid=2'), '')
  assert.equal(target(byId('P3333')), 'id=3333')
  assert.throws(() => target({ cid: 'bank', pid: '2' }))
  assert.throws(() => target({ cid: 'bank', pid: 'id7&cid=2' }))
})
test('题库和比赛的记录与提交目标互不混用', () => {
  const problem = byId('3333')
  const record = (sid, path) =>
    '<tr><td>' + sid + '</td><td>demo</td><td><a href="problem.php?' + path + '">题</a></td><td>AC</td></tr>'
  const status =
    '<table>' +
    record(101, 'id=3333') +
    record(103, 'id=3333&cid=4&pid=5') +
    record(102, 'id=3334') +
    '</table>'
  assert.deepEqual(
    records(status, 'demo', problem, '3333').map((item) => item.sid),
    ['101']
  )
  const form = (id) => '<form id="frmSolution"><input type="hidden" name="id" value="' + id + '"></form>'
  assert.equal(submission(form(3333), problem, 'cpp', 'demo').get('id'), '3333')
  assert.throws(() => submission(form(5555), problem, 'cpp', 'demo'), /不匹配/)
  assert.throws(() => submission('<form id="frmSolution"></form>', problem, 'cpp', 'demo'), /不匹配/)
})
test('题库查询仅接受有效分页，编码分类关键词，单次只请求列表', async () => {
  for (const page of [0, -1, 2.5, '1&search=213', 10000, null, []]) assert.throws(() => bankPath({ page }))
  const school = new School()
  const paths = []
  school.request = async (path) => {
    paths.push(path)
    return mockPage
  }
  const data = await school.execute('bank', { page: 3, search: 'C++ & 图' })
  assert.equal(data.items.length, 4)
  assert.deepEqual(paths, ['problemset.php?page=3&search=C%2B%2B+%26+%E5%9B%BE'])
})
test('同一会话复用列表请求，失败可重试，退出后不保留缓存', async () => {
  let calls = 0
  const cache = createBankCache(async () => {
    calls++
    if (calls === 1) throw Error('offline')
    return { items: [], pages: 1 }
  })
  await assert.rejects(cache.get('', 1), /offline/)
  await Promise.all([cache.get('', 1), cache.get('', 1)])
  assert.equal(calls, 2)
  cache.clear()
  await cache.get('', 1)
  assert.equal(calls, 3)
})
