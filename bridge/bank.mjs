import { load } from 'cheerio'
import { base, numeric } from './parse.mjs'

const text = (node) => node.text().trim().replace(/\s+/g, ' ')
const count = (s) => (/^\d{1,12}$/.test(s) ? Number(s) : null)
function linkParams(link, endpoint) {
  try {
    const url = new URL(link.attr('href'), base)
    if (url.origin === new URL(base).origin && url.pathname.endsWith('/' + endpoint)) return url.searchParams
  } catch {}
  return new URLSearchParams()
}

// LBOJ's search field searches names and sources. A number there is *not*
// a problem ID. Exact IDs use the normal problem.php?id= route instead.
export function bankPath({ page = 1, search = '' } = {}) {
  if (!/^[1-9]\d{0,3}$/.test(String(page)) || !['string', 'number'].includes(typeof page))
    throw Error('题库页码无效。')
  if (
    typeof search !== 'string' ||
    search.length > 80 ||
    /[\u0000-\u0009\u000b\u000c\u000e-\u001f]/.test(search)
  )
    throw Error('请缩短题名或分类关键词。')
  return 'problemset.php?' + new URLSearchParams({ page: String(page), search: search.trim() })
}

// category.php lists sources and topics independently of the current page.
// Keep embedded line breaks (URLSearchParams escapes them) and the actual search parameter, including encoded + and & in topic names.
export function parseBankTypes(html) {
  const $ = load(html)
  const names = new Set()
  $('a[href*="problemset.php?"]').each((_, el) => {
    const value = linkParams($(el), 'problemset.php').get('search')?.trim()
    if (value && value.length <= 80 && !/[\u0000-\u0009\u000b\u000c\u000e-\u001f\ufffd]/.test(value))
      names.add(value)
  })
  if (!names.size) throw Error('学校未返回可识别的分类目录。')
  return [...names]
}

function state(cell) {
  if (
    cell.find('.accepted,.checkmark,.glyphicon-ok,.fa-check,.label-success').length ||
    /^(?:AC|已通过|通过|√|✓|✔)$/i.test(text(cell))
  )
    return 'ac'
  if (
    cell.find(
      '.wrong,.failed,.unaccepted,.rejected,.remove,.close,.times,.glyphicon-remove,.fa-times,.label-danger'
    ).length ||
    /^(?:WA|未通过|错误|✗|✘|×)$/i.test(text(cell))
  )
    return 'failed'
  return cell.find('.status').length && !text(cell) ? 'none' : 'unknown'
}
function stats($, row) {
  const numbers = row
    .find('a[href*="status.php"],a[href*="problemstatus.php"]')
    .toArray()
    .map((el) => text($(el)))
    .join(' ')
  const pair = (numbers || text(row.find('td').eq(-2))).match(
    /(?:^|[^\d.])(\d[\d,]*)\s*\/\s*(\d[\d,]*)(?!\d)/
  )
  const values = row
    .find('a[href*="status.php"],a[href*="problemstatus.php"]')
    .toArray()
    .map((el) => text($(el)).replaceAll(',', ''))
    .filter((n) => count(n) !== null)
  const [accepted, submitted] = pair ? pair.slice(1, 3).map((n) => n.replaceAll(',', '')) : values
  const ac = count(accepted),
    total = count(submitted)
  const shown =
    row.find('[aria-valuenow]').attr('aria-valuenow') ??
    text(row.find('td').last()).match(/(\d+(?:\.\d+)?)\s*%/)?.[1]
  const percent = /^\d+(?:\.\d+)?$/.test(shown) && +shown <= 100 ? +shown : null
  const valid = ac !== null && total !== null && ac <= total
  return {
    accepted: valid ? ac : null,
    submitted: valid ? total : null,
    rate: total === 0 ? null : (percent ?? (valid ? (ac * 100) / total : null)),
  }
}

export function parseBank(html) {
  const $ = load(html)
  const rows = new Map()
  let pages = 1
  $('a[href*="problemset.php?"]').each((_, el) => {
    const p = linkParams($(el), 'problemset.php').get('page')
    if (/^[1-9]\d{0,3}$/.test(p)) pages = Math.max(pages, Number(p))
  })
  $('table tr').each((_, el) => {
    const row = $(el),
      cells = row.find('td')
    const links = row.find('a[href*="problem.php?"]').toArray()
    for (const link of links) {
      const q = linkParams($(link), 'problem.php'),
        id = q.get('id')
      if (!numeric(id) || q.has('cid') || rows.has(id)) continue
      const title = text($(link)).replace(/\s*✦$/, '')
      if (!title || title === id) continue
      const tags = new Set()
      row.find('[fd=source] a,.show_tag_controled a,a[href*="problemset.php?search="]').each((_, tag) => {
        const node = $(tag)
        const label = (
          node.attr('title') ||
          linkParams(node, 'problemset.php').get('search') ||
          text(node)
        ).trim()
        if (label && label.length <= 80) tags.add(label)
      })
      rows.set(id, {
        cid: 'bank',
        pid: 'id' + id,
        id,
        title,
        tags: [...tags],
        status: state(cells.first()),
        ...stats($, row),
      })
    }
  })
  if (
    !rows.size &&
    !/题目编号|题号|Problem\s*ID/i.test(text($('table th,table thead'))) &&
    !/没有找到|没有符合|无匹配|暂无题目|No (?:matching )?(?:results|problems)/i.test(text($('body')))
  )
    throw Error('学校未返回可识别的题库列表，请检查账号权限或稍后重试。')
  return { items: [...rows.values()], pages }
}
