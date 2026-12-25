import { load } from 'cheerio'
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
  cookies = new Map()
  gids = new Map()
  slots = new Map()
  sids = new Set()
  busy = false
  async request(path, data, referer = 'index.php', hops = 0) {
    const url = new URL(path, base)
    if (url.origin !== new URL(base).origin || url.username || url.password || hops > 5)
      throw Error('学校返回了异常的跳转地址。')
    const headers = {
      cookie: Array.from(this.cookies, ([k, v]) => k + '=' + v).join('; '),
      referer: base + referer,
      'user-agent': 'Mozilla/5.0 NewOJ/1.0',
    }
    if (data) headers.origin = url.origin
    const r = await fetch(url, {
      redirect: 'manual',
      headers,
      method: data ? 'POST' : 'GET',
      body: data,
      signal: AbortSignal.timeout(14500),
    })
    for (const line of r.headers.getSetCookie()) {
      const pair = line.split(';')[0],
        i = pair.indexOf('=')
      if (i > 0) this.cookies.set(pair.slice(0, i), pair.slice(i + 1))
    }
    if ([301, 302, 303].includes(r.status))
      return this.request(new URL(r.headers.get('location'), url), null, referer, hops + 1)
    if (!r.ok) throw Error('学校服务器响应异常 (' + r.status + ')')
    if (r.headers.get('content-type')?.startsWith('image/')) {
      const mime = r.headers.get('content-type').split(';')[0]
      if (!/^image\/(?:png|jpeg|gif|webp|bmp)$/i.test(mime)) throw Error('图片格式不支持')
      const buf = await r.arrayBuffer()
      if (buf.byteLength > 6000000) throw Error('图片太大')
      return 'data:' + mime + ';base64,' + Buffer.from(buf).toString('base64')
    }
    const html = await r.text()
    if (
      this.user &&
      /name=['"]?password\b/i.test(html) &&
      /name=['"]?user_id\b/i.test(html) &&
      /登录\s*-\s*lboj/i.test(html)
    )
      throw authError()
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
    const data = hidden(form)
    data.set('user_id', user.trim())
    // Match jsMd5() on the school login form. The original password stays on loopback.
    if (!/jsMd5\s*\(/i.test(form.attr('onsubmit') || '')) throw Error('学校已更改登录方式，请更新连接服务。')
    data.set('password', createHash('md5').update(password).digest('hex'))
    data.set('submit', '')
    await this.csrf(data, 'loginpage.php')
    await this.request('login.php', data, 'loginpage.php')
    const check = await this.request('contest.php')
    if (
      load(check)('form[action*="login.php"] input[name=password]').length ||
      !/(?:contest\.php\?|logout\.php|竞赛|比赛)/i.test(check)
    )
      throw Error('登录未成功，请检查学号、密码和学校的登录要求。')
    this.user = user.trim()
    return { user: this.user, ...contests(check) }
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
      const fields = submission(await this.request(page), p, p.language, p.source)
      await this.csrf(fields, page)
      const reply = (await this.request('submit.php', fields, page)).trim()
      const sid = numeric(reply) ? reply : reply.match(/(?:solution_id|sid)=(\d+)/)?.[1]
      if (sid && +sid > +(before[0]?.sid || 0)) {
        this.sids.add(sid)
        return { sid }
      }
      const after = await this.history(p)
      if (after.length && +after[0].sid > +(before[0]?.sid || 0)) return { sid: after[0].sid }
      throw Error('学校未返回可确认的提交编号，请先检查提交记录，避免重复提交。')
    } finally {
      this.busy = false
    }
  }
  async execute(action, p) {
    switch (action) {
      case 'profile':
        return profile(await this.request('userinfo.php?user=' + encodeURIComponent(this.user)))
      case 'contests':
        if (numeric(p.page)) return contests(await this.request('contest.php?page=' + p.page))
        break
      case 'questions':
        if (numeric(p.cid)) {
          const rows = questions(await this.request('contest.php?cid=' + p.cid), p.cid, this.gids)
          this.slots.set(p.cid, rows)
          return rows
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
