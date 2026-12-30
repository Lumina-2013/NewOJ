import { load } from 'cheerio'
import { base, numeric } from './parse.mjs'

const clean = (el) => el.text().trim().replace(/\s+/g, ' ')
const unavailable = '这场比赛暂未开放排行榜，或学校没有返回可用榜单。'

// Follow only the public rank link offered by this contest, with a matching contest number.
export function rankPath(html, cid) {
  if (!numeric(cid)) return null
  const $ = load(html)
  $(
    'script,style,template,[hidden],.hidden,[style*="display:none"],[style*="display: none"],[aria-disabled="true"],.disabled'
  ).remove()
  const links = $('a[href]').toArray()
  for (const el of links) {
    let url
    try {
      url = new URL($(el).attr('href'), base)
    } catch {
      continue
    }
    if (url.origin !== new URL(base).origin || url.username || url.password) continue
    if (
      !/^\/(?:contest[-_]?)?(?:rank(?:list)?|standing[s]?|scoreboard)(?:[-_](?:oi|acm|ioi|icpc|oi2))?\.php$/i.test(
        url.pathname
      )
    )
      continue
    if (url.searchParams.get('cid') !== String(cid)) continue
    return url.pathname.slice(1) + '?cid=' + cid
  }
  return null
}

const isRank = (s) => /^(?:名次|排名|排行|序号|rank(?:ing)?|place|pos(?:ition)?|#)$/i.test(s)
const isAccount = (s) =>
  /^(?:账号|帐号|学号|用户(?:名|id)?|队伍|队名|user(?:name|id)?|team(?:name|id)?|id|选手|参赛者)$/i.test(s)
const isName = (s) => /昵称|姓名|名字|nick|^name$/i.test(s)
const isScore = (s) => /总分|分数|得分|成绩|通过|解题|解决|score|solved|^ac$|^total$|积分/i.test(s)
export function parseRankings(html, user) {
  const $ = load(html)
  $('script,style,template,[hidden],.hidden,[style*="display:none"],[style*="display: none"]').remove()
  for (const table of $('table').toArray()) {
    const trs = $(table)
      .find('tr')
      .toArray()
      .filter((el) => $(el).closest('table')[0] === table)
    const cells = (tr) =>
      $(tr)
        .children('td,th')
        .toArray()
        .map((el) => $(el))
    const head = trs.slice(0, 6).find((tr) => {
      const labels = cells(tr).map((c) => clean(c).replace(/\s/g, ''))
      return labels.some(isRank) && (labels.some(isAccount) || labels.some(isName) || labels.some(isScore))
    })
    if (!head) continue
    const titles = cells(head).map(clean)
    const keys = titles.map((t) => t.replace(/\s/g, ''))
    const rank = keys.findIndex(isRank),
      account = keys.findIndex(isAccount),
      name = keys.findIndex(isName)
    const columns = titles
      .map((title, i) => ({ title, i }))
      .filter(
        ({ i, title }) =>
          i !== rank &&
          i !== account &&
          i !== name &&
          title &&
          !/学院|班级|学校|单位|group|class|school|email|邮箱|电话|操作|真实姓名|ip地址/i.test(title)
      )
    const rows = []
    for (const tr of trs.slice(trs.indexOf(head) + 1)) {
      const data = cells(tr)
      if (data.length < 3 || $(tr).closest('tfoot').length) continue
      const position = clean(data[rank]).replace(/^#\s*/, '')
      if (!/^\d+\.?$/.test(position)) continue
      const link = $(tr).find('a[href*="userinfo.php"]').first()
      let id = ''
      if (link.length) {
        try {
          id = new URL(link.attr('href'), base).searchParams.get('user') || ''
        } catch {}
      }
      const text = (i) => (data[i] ? clean(data[i]) : '')
      const label = text(account) || clean(link) || id || text(name)
      if (!label) continue
      const nickname = text(name)
      rows.push({
        rank: position.replace(/\.$/, ''),
        label,
        nickname: nickname === label ? '' : nickname,
        self: !!user && (id || label) === user,
        values: columns.map(({ i }) => text(i)),
      })
    }
    if (!rows.length && /封榜|未公开|无权|权限不足|禁止查看|不可查看|未开放/.test(clean($('body'))))
      throw Error(unavailable)
    if (
      !rows.length &&
      trs.some((tr) => cells(tr).length >= 3 && cells(tr).some((c) => c.find('a[href*="userinfo"]').length))
    )
      throw Error('暂时无法识别学校的榜单格式。')
    return { columns: columns.map((c) => c.title), rows }
  }
  throw Error(unavailable)
}
