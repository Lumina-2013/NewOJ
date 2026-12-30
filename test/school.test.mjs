import test from 'node:test'
import assert from 'node:assert/strict'
import {
  contests,
  contestProgress,
  questions,
  statement,
  profile,
  records,
  target,
  status,
  details,
} from '../bridge/parse.mjs'
import { School, submission } from '../bridge/client.mjs'

const home =
  '<table><tr><td>52</td><td><a href="contest.php?cid=52">练习</a></td><td>进行中</td></tr></table><a href="?page=2">2</a>'
const list =
  '<div id="main"><a href="problem.php?cid=52&pid=0">A</a><a href="problem.php?cid=52&pid=0">求和</a><a href="problem.php?cid=52&pid=1">B</a><a href="problem.php?cid=7&pid=0">C</a></div>'
const prob = { cid: '52', pid: '0' }
test('同一个代码块里的输入输出可生成独立样例，忽略说明和源码', () => {
  const body = [
    '### 输入输出样例',
    '**样例 #1**',
    '~~~\n输入：\n2 1\n7 -9\n输出：\n-2\n~~~',
    '**样例 #2**',
    '~~~text\nInput: 1\nOutput: 0\n~~~',
    '~~~\nint x;\n输入：\n0\n输出：\n0\n~~~',
    '### 样例解释',
    '输入：不能当成数据',
  ].join('\n\n')
  const data = statement('<div id="description"><div class="md">' + body + '</div></div>')
  assert.deepEqual(data.examples, [
    { input: '2 1\n7 -9', output: '-2' },
    { input: '1', output: '0' },
  ])
})
test('LBOJ mixed links and numbered Markdown examples', () => {
  const rows = questions(list.replace('>A</a>', '>A</a><a href="problem.php?id=1357">A</a>'), '52')
  assert.equal(rows.length, 2)
  assert.equal(rows[0].pid, '0')
  const block =
    '<div id="description"><div class="md">## 题目描述\n求和\n\n## 输入输出样例\n\n输入 #1\n\n~~~\n1 2\n~~~\n输出 #1\n\n~~~\n3\n~~~\n\n输入 #2\n\n~~~\n2 2\n~~~\n输出 #2\n\n~~~\n4\n~~~</div></div>'
  const data = statement(block)
  assert.deepEqual(data.sections[1].examples, [
    { input: '1 2', output: '3' },
    { input: '2 2', output: '4' },
  ])
})
const page =
  '<main id="main"><h1>问题 A: 求和</h1>时间限制：1 s 内存限制：128 MB <a href="status.php?problem_id=1357">记录</a><h4 class="ui header">题目描述</h4><div class="ui segment" id="description"><p>计算 $a_i+b_i$</p><script>bad()</script><img src="/upload/image.png"></div><h4 class="ui header">样例输入</h4><div><pre>1<br>2</pre></div><h4 class="ui header">样例输出</h4><div><pre>3</pre></div></main>'
const form =
  '<form id="frmSolution" action="submit.php"><input type="hidden" name="cid" value="52"><input type="hidden" name="pid" value="0"><select name="language"><option value="0">C</option><option value="12">C++17</option></select><textarea name="source"></textarea></form>'
const row = (sid, name, pid) =>
  '<tr><td>' +
  sid +
  '</td><td><a href="userinfo.php?user=' +
  name +
  '">昵称</a></td><td><a href="problem.php?cid=52&pid=' +
  pid +
  '">题目</a></td><td result="4"></td></tr>'
const log =
  '<table>' + row('254', 'student', 0) + row('256', 'another', 0) + row('255', 'student', 1) + '</table>'
test('题单按本人和比赛统计，保留已通过状态，区分错误、未交、评测中和记录不全', () => {
  const slots = ['0', '1', '2', '3'].map((pid) => ({ ...prob, pid }))
  const fail = (sid, pid) => row(sid, 'student', pid).replace('result="4"', 'result="6"')
  const html =
    '<table>' +
    row('9', 'student', 0) +
    fail('10', 0) +
    fail('11', 1) +
    row('12', 'other', 1) +
    row('13', 'student', 2).replace('cid=52', 'cid=51') +
    row('14', 'student', 3).replace('result="4"', 'result="3"') +
    '</table>'
  const result = contestProgress(html, 'student', slots, new Map())
  assert.deepEqual(result, { 0: 'ac', 1: 'failed', 2: 'unknown', 3: 'pending' })
  assert.equal(contestProgress(log, 'student', slots, new Map())[2], 'none')
  assert.equal(
    contestProgress(log + '<a href="status.php?top=254">下一页</a>', 'student', slots, new Map())[2],
    'unknown'
  )
})

test('pagination, deduplication and zero-based contest numbers', () => {
  assert.deepEqual(contests(home), { items: [{ cid: '52', title: '练习', state: '进行中' }], pages: 2 })
  assert.deepEqual(questions(list, '52'), [
    { ...prob, title: '求和' },
    { cid: '52', pid: '1', title: 'B' },
  ])
  assert.equal(target(prob), 'cid=52&pid=0')
  assert.throws(() => target({ ...prob, pid: '1&cid=2' }))
})
test('math, image placeholders and explicit samples', () => {
  const data = statement(page)
  assert.equal(data.title, '求和')
  assert.equal(data.time, '1 s')
  assert.equal(data.memory, '128 MB')
  assert.equal(data.gid, '1357')
  assert.ok(data.sections[0].md.includes('$a_i+b_i$'))
  assert.ok(!data.sections[0].md.includes('bad()'))
  assert.match(data.sections[0].md, /oj-image-0/)
  assert.deepEqual(data.examples, [{ input: '1\n2', output: '3' }])
})
test('legacy embedded examples, malformed breaks and Markdown fences', () => {
  const fixture =
    '<div id="description"><div class="md"><h3>【输入样例】</h3><pre>4<br a="">5</pre><h3>【输出样例】</h3><pre>9</pre><h3>样例输入 2</h3><pre>7 4</pre><h3>样例输出 2</h3><pre>11</pre></div></div>'
  assert.deepEqual(statement(fixture).examples, [
    { input: '4\n5', output: '9' },
    { input: '7 4', output: '11' },
  ])
  const raw =
    '<div id="description"><div class="md">## 样例输入\n~~~\n2\n~~~\n## 样例输出\n~~~\n0\n~~~</div></div>'
  assert.deepEqual(statement(raw).examples, [{ input: '2', output: '0' }])
})
test('contest language selection and mismatch rejection', () => {
  const params = submission(form, prob, 'cpp', 'int main(){}')
  assert.equal(params.get('language'), '12')
  assert.equal(params.get('pid'), '0')
  assert.throws(() => submission(form, { ...prob, pid: '4' }, 'cpp', 'anything'))
  assert.throws(() => submission('登录', prob, 'cpp', 'anything'))
})
test('identity matching, profile and verdict formats', () => {
  assert.deepEqual(
    records(log, 'student', prob).map((x) => x.sid),
    ['254']
  )
  assert.deepEqual(profile('<div id="main">通过 6 题 排名 120 积分 80</div>'), {
    rank: '120',
    points: '80',
    solved: '6',
  })
  assert.equal(status('6,123,1,none,65').score, 65)
  assert.equal(status('1,,').done, false)
  assert.equal(status('11,,,none,0').score, 0)
  assert.throws(() => status('<html>login</html>'))
  assert.equal(
    details(
      'filename | size | verdict | mem | time\n001.in | 3 | AC | 4 KB | 2 ms\n2.in | 4 | WA | 8 KB | 9 ms'
    ).tests.length,
    2
  )
})
test('local simulation of login, authenticated submission, polling and details', async () => {
  const s = new School()
  const source = 'int main(){return 0;}'
  let count = 0
  s.request = async (path, data) => {
    if (path === 'loginpage.php') return '<form action="login.php" onsubmit="return jsMd5();"></form>'
    if (path === 'csrf.php') return '<input name="csrf" value="token">'
    if (path === 'template/syzoj/login_user_id.php') return '<a href="logout.php">退出</a>'
    if (path === 'login.php') {
      assert.equal(data.get('csrf'), 'token')
      assert.equal(data.get('password').length, 32)
      return ''
    }
    if (path === 'contest.php') return home
    if (path.startsWith('status.php?')) return log
    if (path.startsWith('submitpage.php?')) return form
    if (path === 'submit.php?ajax') {
      count++
      assert.equal(data.get('pid'), '0')
      assert.equal(data.get('source'), source)
      assert.equal(data.get('csrf'), 'token')
      return '257'
    }
    if (path === 'status-ajax.php?solution_id=257') return '4,123,2,none,100'
    if (path === 'reinfo.php?sid=257') return '<pre>sample1.in | 10 | AC | 8 | 2</pre>'
    throw Error(path)
  }
  assert.equal((await s.login({ user: 'student', password: 'fixture' })).user, 'student')
  const params = { ...prob, source, language: 'cpp' }
  const pending = s.execute('submit', params)
  await assert.rejects(s.execute('submit', params))
  const { sid } = await pending
  assert.equal(count, 1)
  assert.equal(sid, '257')
  const result = await s.execute('result', { sid })
  assert.equal(result.score, 100)
  assert.equal(result.tests[0].result, 'AC')
  await assert.rejects(s.execute('result', { sid: '999' }))
})

test('HUSTOJ 提交跳转中的 top 编号可确认提交', async () => {
  const s = new School()
  s.user = 'student'
  s.request = async (path) => {
    if (path.startsWith('status.php?')) return log
    if (path.startsWith('submitpage.php?')) return form
    if (path === 'csrf.php') return '<input name="csrf" value="token">'
    if (path === 'submit.php?ajax') {
      s.lastUrl = 'http://lboj.com.cn/status.php?user_id=student&cid=52&top=257&fixed='
      return '<html>status page</html>'
    }
    throw Error(path)
  }
  const { sid } = await s.execute('submit', { ...prob, source: 'int main(){}', language: 'cpp' })
  assert.equal(sid, '257')
})

test('提交被冷却拦截时给出明确原因', async () => {
  const s = new School()
  s.user = 'student'
  s.request = async (path) => {
    if (path.startsWith('status.php?')) return log
    if (path.startsWith('submitpage.php?')) return form
    if (path === 'csrf.php') return '<input name="csrf" value="token">'
    if (path === 'submit.php?ajax') {
      return '-1'
    }
    throw Error(path)
  }
  await assert.rejects(
    s.execute('submit', { ...prob, source: 'int main(){}', language: 'cpp' }),
    /提交过于频繁/
  )
})

test('比赛状态在 contestrank 链接下仍能识别本人记录', () => {
  const html =
    '<table>' +
    row('254', 'student', 0)
      .replace('userinfo.php?user=student', 'contestrank.php?cid=52&user_id=student')
      .replace('>昵称<', '>student<') +
    '</table>'
  assert.deepEqual(
    records(html, 'student', prob).map((x) => x.sid),
    ['254']
  )
})
