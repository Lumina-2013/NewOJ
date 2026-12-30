import test from 'node:test'
import assert from 'node:assert/strict'
import { rankPath, parseRankings } from '../bridge/rankings.mjs'
import { School } from '../bridge/client.mjs'

const contest = '<a href="contestrank-oi.php?cid=73">排名</a>'
const oi =
  '<table><tr><th>名次</th><th>用户名</th><th>昵称</th><th>总分</th><th>A</th><th>B</th></tr><tr><td>2</td><td><a href="userinfo.php?user=demo">demo</a></td><td>测试</td><td>150</td><td>100</td><td>50</td></tr><tr><td>2</td><td>demo2</td><td>二</td><td>150</td><td>50</td><td>100</td></tr></table>'
test('只使用当前比赛在学校站点给出的榜单入口', () => {
  assert.equal(rankPath(contest, '73'), 'contestrank-oi.php?cid=73')
  assert.equal(rankPath(contest, '72'), null)
  assert.equal(rankPath('<a href="https://example.org/contestrank.php?cid=73">榜单</a>', '73'), null)
  assert.equal(rankPath('<a href="submit.php?cid=73">提交</a>', '73'), null)
})
test('保留学校颁发的并列名次、本人、分数和小题结果', () => {
  const result = parseRankings(oi, 'demo')
  assert.deepEqual(result.columns, ['总分', 'A', 'B'])
  assert.deepEqual(result.rows[0], {
    rank: '2',
    label: 'demo',
    nickname: '测试',
    self: true,
    values: ['150', '100', '50'],
  })
  assert.equal(result.rows[1].rank, '2')
  assert.equal(result.rows[1].self, false)
})
test('ACM 表格保留罚时与空白项，忽略页脚', () => {
  const x = parseRankings(
    '<table><tr><td>Rank</td><td>User ID</td><td>Solved</td><td>Penalty</td><td>A</td></tr><tr><td>1</td><td>echo</td><td>0</td><td>20</td><td></td></tr><tfoot><tr><td>1</td><td>total</td><td>0</td></tr></tfoot></table>',
    'echo'
  )
  assert.equal(x.rows.length, 1)
  assert.deepEqual(x.rows[0].values, ['0', '20', ''])
})
test('学校没有开放排行时不向榜单接口发请求', async () => {
  const school = new School(),
    requests = []
  school.request = async (url) => {
    requests.push(url)
    return '<div>未开放</div>'
  }
  await assert.rejects(school.execute('rankings', { cid: '73' }), /没有.*开放/)
  assert.deepEqual(requests, ['contest.php?cid=73'])
  assert.throws(() => parseRankings('<html>封榜</html>', 'demo'), /暂未开放/)
})
test('已打开作业的题目与排名共用比赛入口', async () => {
  const school = new School(),
    requests = []
  school.user = 'demo'
  school.request = async (url) => {
    requests.push(url)
    return url.startsWith('contest.php') ? contest : oi
  }
  await school.execute('questions', { cid: '73' })
  assert.equal((await school.execute('rankings', { cid: '73' })).rows[0].self, true)
  assert.deepEqual(requests, ['contest.php?cid=73', 'contestrank-oi.php?cid=73'])
})
