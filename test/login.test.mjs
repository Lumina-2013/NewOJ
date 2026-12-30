import test from 'node:test'
import assert from 'node:assert/strict'
import { School } from '../bridge/client.mjs'
import { loginPage, loginIssue, accountState } from '../bridge/login.mjs'
const loginForm =
  '<form action="login.php" onSubmit="return jsMd5();"><input name="user_id"><input name="password"></form>'
const signed = '<a href="userinfo.php?user=student">个人主页</a><a href="logout.php">退出</a>'
const guest = '<a class="ui button" href="loginpage.php">登录</a>'
const fixture = { user: 'student', password: 'some fixture' }
function scenario({ widget = signed, post = '', contest = '<h1>作业</h1>', form = loginForm } = {}) {
  const s = new School()
  const requests = []
  s.request = async (path, body) => {
    requests.push(path)
    if (path === 'loginpage.php') return form
    if (path === 'csrf.php') return '<input name=csrf value=t>'
    if (path === 'login.php') return post
    if (path === 'template/syzoj/login_user_id.php') return widget
    if (path === 'contest.php') {
      if (contest instanceof Error) throw contest
      return contest
    }
    throw Error('Unexpected request')
  }
  return { s, requests }
}
test('已登录的空作业页不依赖“比赛”关键字', async () => {
  const { s, requests } = scenario()
  const info = await s.login(fixture)
  assert.equal(info.user, fixture.user)
  assert.deepEqual(info.items, [])
  assert.equal(requests.filter((p) => p === 'login.php').length, 1)
})
test('已登录后作业加载超时，保留会话并允许补同步', async () => {
  const { s } = scenario({ contest: Error('timeout') })
  assert.equal((await s.login(fixture)).refresh, true)
  assert.equal(s.user, fixture.user)
})
test('访客页面包含比赛标题甚至公开题单也不能判定登录成功', async () => {
  const { s } = scenario({
    widget: guest,
    contest: '比赛作业 <table><tr><td><a href="contest.php?cid=410">公开比赛</a></td></tr></table>',
  })
  await assert.rejects(s.login(fixture), /未登录状态/)
  assert.equal(s.user, undefined)
})
test('拒绝把其他账户或不明响应当成成功登录', async () => {
  assert.equal(accountState(signed, 'other'), 'different')
  await assert.rejects(
    scenario({ widget: signed.replace('student', 'other') }).s.login(fixture),
    /账号与输入不一致/
  )
  await assert.rejects(scenario({ widget: '', contest: '竞赛系统维护' }).s.login(fixture), /无法确认/)
  assert.equal(loginPage('<script>location.href="loginpage.php"</script>'), true)
  assert.equal(loginPage(signed + loginForm), false)
})
test('表单识别额外验证，学校拒绝时只显示安全分类，绝不重复登录', async () => {
  const extra = scenario({ form: loginForm.replace('</form>', '<input name=vcode></form>') })
  await assert.rejects(extra.s.login(fixture), /验证码/)
  assert.deepEqual(extra.requests, ['loginpage.php'])
  for (const [reason, pattern] of [
    ['验证码错误', /验证码/],
    ['登录过于频繁', /限制登录/],
    ['CSRF token expired', /表单已过期/],
    ['用户名或密码错误', /拒绝/],
  ]) {
    const post = '<script>alert("' + reason + ' private data"); history.go(-1)</script>'
    const { s, requests } = scenario({ post })
    await assert.rejects(s.login(fixture), pattern)
    assert.ok(!loginIssue(post).includes('private data'))
    assert.equal(requests.filter((x) => x === 'login.php').length, 1)
  }
})
