import { load } from 'cheerio'
import { loginIssue, loginPage, accountState } from './login.mjs'
import { rankPath, parseRankings } from './rankings.mjs'
import { bankPath, parseBank, parseBankTypes } from './bank.mjs'
import { createHash } from 'node:crypto'
import {
  base,
  contests,
  questions,
  contestProgress,
  statement,
  profile,
  records,
  status,
  details,
  numeric,
  target,
} from './parse.mjs'

const authError = () => Object.assign(Error('登录已失效，请重新登录 LBOJ。'), { status: 401 })
function hidden(form) {
  const data = new URLSearchParams()
  form.find('input[type=hidden][name]').each((i, el) => data.set(el.attribs.name, el.attribs.value || ''))
  return data
}
export function submission(html, problem, language, source) {
  const $ = load(html),
    form = $('form#frmSolution, form[action*="submit.php"]').first()
  if (!form.length || form.find('input[name=vcode]').length)
    throw Error('该题暂不可提交，或学校要求额外验证。')
  const fields = hidden(form),
    q = new URLSearchParams(target(problem))
  for (const [key, value] of q) {
    if (fields.has(key) && fields.get(key) !== value) throw Error('提交页的题号不匹配，已停止提交。')
    fields.set(key, value)
  }
  if (q.has('cid') && fields.get('id') && fields.get('id') !== '0')
    throw Error('比赛提交页题号不明确，已停止提交。')
  if (problem.cid === 'bank' && (Number(fields.get('cid')) > 0 || !hidden(form).has('id')))
    throw Error('学校返回的提交页与题库题号不匹配，已停止提交。')
  if (!['c', 'cpp'].includes(language)) throw Error('请选择 C 或 C++。')
  const options = form
    .find('select[name=language] option, #language option')
    .toArray()
    .filter((x) => !$(x).is('[disabled]'))
  const match = options.filter((o) =>
    language === 'cpp'
      ? /^(?:GNU\s*)?C\+\+/i.test($(o).text().trim())
      : /^(?:GNU\s*)?C(?![+#a-z])/i.test($(o).text().trim())
  )
  const choice = match.find((o) => /17/.test($(o).text())) || match[0]
  if (options.length && !choice) throw Error('这场比赛没有开放所选语言。')
  fields.set('language', choice ? $(choice).attr('value') : language === 'cpp' ? '1' : '0')
  fields.set('source', source)
  fields.delete('test_run')
  fields.delete('solution_id')
  return fields
}

export class School {
  constructor(network = null) {
    this.network = network
  }
  close() {
    this.cookies.clear()
    return this.network?.close()
  }
  cookies = new Map()
  gids = new Map()
  slots = new Map()
  rankLinks = new Map()
  sids = new Set()
  busy = false
  lastUrl = ''
  async request(path, data, referer = 'index.php', hops = 0) {
    const url = new URL(path, base)
    if (url.origin !== new URL(base).origin || url.username || url.password || hops > 5)
      throw Error('学校返回了异常的跳转地址。')
    const headers = {
      referer: new URL(referer, base).href,
      'Cache-Control': 'no-cache, no-store',
      Pragma: 'no-cache',
    }
    if (path === 'csrf.php' || path === 'template/syzoj/login_user_id.php')
      headers['X-Requested-With'] = 'XMLHttpRequest'
    if (data) headers.origin = url.origin
    const options = {
      redirect: 'manual',
      headers,
      method: data ? 'POST' : 'GET',
      body: data,
      signal: AbortSignal.timeout(14500),
    }
    let r,
      finalUrl = url.href
    if (this.network) {
      const result = await this.network.send(url, options)
      r = result.response
      finalUrl = result.finalUrl
    } else {
      headers['user-agent'] = 'Mozilla/5.0 NewOJ/1.0'
      if (this.cookies.size) headers.cookie = Array.from(this.cookies, ([k, v]) => k + '=' + v).join('; ')
      r = await fetch(url, options)
      for (const line of r.headers.getSetCookie()) {
        const pair = line.split(';')[0],
          i = pair.indexOf('=')
        if (i > 0) {
          if (!pair.slice(i + 1) || /;\s*max-age=0(?:;|$)/i.test(line)) this.cookies.delete(pair.slice(0, i))
          else this.cookies.set(pair.slice(0, i), pair.slice(i + 1))
        }
      }
    }
    if ([301, 302, 303].includes(r.status)) {
      const location = new URL(r.headers.get('location'), url)
      this.lastUrl = location.href
      return this.request(location, null, referer, hops + 1)
    }
    if (!r.ok) throw Error('学校服务器响应异常 (' + r.status + ')')
    this.lastUrl = finalUrl
    if (r.headers.get('content-type')?.startsWith('image/')) {
      const mime = r.headers.get('content-type').split(';')[0]
      if (!/^image\/(?:png|jpeg|gif|webp|bmp)$/i.test(mime)) throw Error('图片格式不支持')
      const buf = await r.arrayBuffer()
      if (buf.byteLength > 6000000) throw Error('图片太大')
      return 'data:' + mime + ';base64,' + Buffer.from(buf).toString('base64')
    }
    const html = await r.text()
    if (this.user && loginPage(html)) throw authError()
    return html
  }
  async csrf(fields, page) {
    const html = await this.request('csrf.php', null, page)
    const value = load(html)('input[name=csrf]').val() || fields.get('csrf')
    if (!value) throw Error('未取得学校表单令牌，请重新登录。')
    fields.set('csrf', value)
  }
  async login({ user, password }) {
    if (typeof user !== 'string' || !user.trim() || typeof password !== 'string' || !password)
      throw Error('请填写学号和密码。')
    const html = await this.request('loginpage.php')
    const form = load(html)('form[action*="login.php"]').first()
    if (!form.length) throw Error('LBOJ 登录页面已变化。')
    if (form.find('input[name=vcode],input[name=captcha]').length)
      throw Error('学校要求验证码，请先在 LBOJ 完成验证后重试。')
    const data = hidden(form)
    data.set('user_id', user.trim())
    // Match jsMd5() on the school login form. The original password stays on loopback.
    if (!/jsMd5\s*\(/i.test(form.attr('onsubmit') || '')) throw Error('学校已更改登录方式，请更新连接服务。')
    data.set('password', createHash('md5').update(password).digest('hex'))
    data.set('submit', '')
    await this.csrf(data, 'loginpage.php')
    const reply = await this.request('login.php', data, 'loginpage.php')
    const issue = loginIssue(reply)
    if (issue) throw Error(issue)
    const name = user.trim()
    // SYZOJ renders the actual account menu with an independent XHR. Contest
    // pages can be empty or temporarily unavailable even after successful login.
    let account = 'unknown'
    try {
      account = accountState(await this.request('template/syzoj/login_user_id.php', null, 'index.php'), name)
    } catch {}
    if (account === 'different') throw Error('学校返回的账号与输入不一致，已取消本次登录。')
    let page = ''
    try {
      page = await this.request('contest.php')
    } catch (e) {
      if (account !== 'signed') throw e
    }
    const guest = loginPage(page)
    const listing = contests(page)
    if (account === 'guest' || (guest && account !== 'signed')) {
      throw Error(loginIssue(page) || '学校仍返回未登录状态，请核对学号和密码，并确认原站能正常登录。')
    }
    if (account !== 'signed' && !listing.items.length && !load(page)('a[href*="logout.php"]').length)
      throw Error('无法确认学校登录状态，请检查网络和学校服务后重试。')
    this.user = name
    if (!page || guest) return { user: name, items: [], pages: 1, refresh: true }
    return { user: name, ...listing }
  }
  async history(p) {
    const key = target(p),
      gid = this.gids.get(key) || (p.pid.startsWith('id') ? p.pid.slice(2) : '')
    const q = new URLSearchParams({ user_id: this.user })
    if (p.pid.startsWith('id')) q.set('problem_id', gid)
    else q.set('cid', p.cid)
    const items = records(await this.request('status.php?' + q), this.user, p, gid)
    for (const item of items) this.sids.add(item.sid)
    return items
  }
  async send(p) {
    if (this.busy) throw Error('请等待上一次提交结束。')
    if (typeof p.source !== 'string' || p.source.trim().length < 10) throw Error('代码过短。')
    this.busy = true
    try {
      const page = 'submitpage.php?' + target(p) + '&langmask=0'
      const before = await this.history(p)
      const beforeSid = +(before[0]?.sid || 0)
      const fields = submission(await this.request(page), p, p.language, p.source)
      await this.csrf(fields, page)
      this.lastUrl = ''
      // The school's own web page submits through submit.php?ajax and gets the new solution id.
      const reply = (await this.request('submit.php?ajax', fields, page)).trim()
      let sid = ''
      if (numeric(reply)) sid = reply
      else {
        // HUSTOJ redirects to status.php?...&top=<solution_id> after accepting a submission.
        const fromUrl = this.lastUrl.match(/[?&](?:top|sid|solution_id)=(\d{1,12})/)?.[1]
        const fromReply =
          reply.match(/fresh_result\(\s*['"]?(\d{1,12})/)?.[1] ||
          reply.match(/["']?(?:solution_id|sid)["']?\s*[:=]\s*["']?(\d{1,12})/)?.[1]
        sid = fromUrl || fromReply || ''
      }
      if (sid && (numeric(reply) || +sid > beforeSid)) {
        this.sids.add(sid)
        return { sid }
      }
      for (let i = 0; i < 3; i++) {
        if (i) await new Promise((resolve) => setTimeout(resolve, 350))
        const after = await this.history(p)
        if (after.length && +after[0].sid > beforeSid) {
          this.sids.add(after[0].sid)
          return { sid: after[0].sid }
        }
      }
      const frequent = reply === '-1' || /频繁|稍后再|太快|等待|cooldown|too\s+fast/i.test(reply)
      let schoolError = ''
      try {
        const $ = load(reply)
        $('script,style,table,form').remove()
        schoolError = $('body').text().replace(/\s+/g, ' ').trim().slice(0, 180)
      } catch {}
      if (
        !frequent &&
        schoolError &&
        /(?:错误|失败|禁止|结束|无权|未开放|未开始|验证码|Invalid|Error|denied|closed)/i.test(schoolError)
      ) {
        throw Error('提交未成功：' + schoolError)
      }
      throw Error(
        frequent
          ? '提交过于频繁，学校要求间隔几秒再提交。请稍后查看提交记录确认。'
          : '学校未确认新的提交编号。可能提交过于频繁（5 秒内只能提交一次），请先查看提交记录，避免重复提交。'
      )
    } finally {
      this.busy = false
    }
  }
  async execute(action, p) {
    switch (action) {
      case 'profile':
        return profile(await this.request('userinfo.php?user=' + encodeURIComponent(this.user)))
      case 'bankTypes':
        return parseBankTypes(await this.request('category.php'))
      case 'bank':
        return parseBank(await this.request(bankPath(p)))
      case 'contests':
        if (numeric(p.page)) return contests(await this.request('contest.php?page=' + p.page))
        break
      case 'questions':
        if (numeric(p.cid)) {
          const page = await this.request('contest.php?cid=' + p.cid)
          const rows = questions(page, p.cid, this.gids)
          this.rankLinks.set(p.cid, rankPath(page, p.cid))
          this.slots.set(p.cid, rows)
          return rows
        }
        break
      case 'rankings':
        if (numeric(p.cid)) {
          const contest = 'contest.php?cid=' + p.cid
          let path = this.rankLinks.get(p.cid)
          if (!path) path = rankPath(await this.request(contest), p.cid)
          if (!path) throw Error('学校没有为这场比赛开放排行榜。')
          this.rankLinks.set(p.cid, path)
          return parseRankings(await this.request(path, null, contest), this.user)
        }
        break
      case 'progress':
        if (this.slots.has(p.cid)) {
          const query = new URLSearchParams({ user_id: this.user, cid: p.cid })
          return contestProgress(
            await this.request('status.php?' + query),
            this.user,
            this.slots.get(p.cid),
            this.gids
          )
        }
        break
      case 'problem': {
        const key = target(p)
        const result = statement(await this.request('problem.php?' + key))
        if (p.cid === 'bank' && result.gid && 'id' + result.gid !== p.pid)
          throw Error('学校返回了不同的题号，请核对编号后重试。')
        if (result.gid) this.gids.set(key, result.gid)
        for (let i = 0; i < result.images.length; i++) {
          const img = await this.request(result.images[i]).catch(() => null)
          result.images[i] = img?.startsWith('data:image/') ? img : null
        }
        return result
      }
      case 'history':
        return this.history(p)
      case 'prepare': {
        const html = await this.request('submitpage.php?' + target(p) + '&langmask=0')
        const fields = submission(html, p, p.language, '')
        const $ = load(html)
        const compiler = $('#language option,select[name=language] option')
          .filter((_, el) => $(el).attr('value') === fields.get('language'))
          .first()
          .text()
          .trim()
        return { compiler: compiler || (p.language === 'cpp' ? 'C++' : 'C') }
      }
      case 'submit':
        return this.send(p)
      case 'result': {
        if (!this.sids.has(p.sid)) throw Error('请从本账号的提交记录选择。')
        const result = status(await this.request('status-ajax.php?solution_id=' + p.sid))
        if (!result.done) return result
        const raw = await this.request(
          (result.code === 11 ? 'ceinfo' : 'reinfo') + '.php?sid=' + p.sid
        ).catch(() => '')
        return { ...result, ...details(raw) }
      }
    }
    throw Error('请求参数不正确。')
  }
}
