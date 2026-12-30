import { load } from 'cheerio'
import Turndown from 'turndown'
import MarkdownIt from 'markdown-it'
import { combinedSamples } from '../src/samples.js'
import { summarize } from '../src/progress.js'
export const base = 'http://lboj.com.cn/'
export const numeric = (x) => /^\d{1,12}$/.test(String(x))
const clean = (x) => x.text().trim().replace(/\s+/g, ' ')
function params(a) {
  try {
    return new URL(a.attr('href'), base).searchParams
  } catch {
    return new URLSearchParams()
  }
}
export function contests(html) {
  const $ = load(html),
    entries = new Map()
  let pages = 1
  $('a[href*="contest.php"], a[href*="page="]').each((_, el) => {
    const a = $(el),
      q = params(a),
      cid = q.get('cid'),
      row = a.closest('tr')
    if (numeric(q.get('page'))) pages = Math.max(pages, Number(q.get('page')))
    if (!numeric(cid) || !row.length) return
    const t = row.find('td')
    const state = clean(t.eq(2)).match(/运行中|已结束|未开始|等待中|进行中|已开始|结束|未公开/)?.[0] || ''
    entries.set(cid, { cid, title: clean(t.eq(1)) || clean(a), state })
  })
  return { items: [...entries.values()], pages }
}
export function questions(html, cid, gids) {
  const $ = load(html),
    items = new Map()
  $('#main a[href*="problem.php"],table a[href*="problem.php"]').each((_, el) => {
    const a = $(el),
      q = params(a),
      pid = q.get('pid'),
      id = q.get('id')
    if (q.has('cid') && q.get('cid') !== cid) return
    const key = numeric(pid) ? pid : numeric(id) ? 'id' + id : null
    if (!key) return
    if (gids && numeric(pid)) {
      const gid = params(a.closest('tr').find('a[href*="problem.php?id="]').first()).get('id')
      if (numeric(gid)) gids.set(target({ cid, pid }), gid)
    }
    const title = clean(a),
      prior = items.get(key)
    if (!prior || prior.title.length < title.length) items.set(key, { cid, pid: key, title })
  })
  // LBOJ links the letter to the public problem and the title to its contest slot.
  const rows = [...items.values()]
  const slots = rows.filter((row) => !row.pid.startsWith('id'))
  return slots.length ? slots : rows
}
export function target({ cid, pid }) {
  if (cid === 'bank' && typeof pid === 'string' && /^id[1-9]\d{0,11}$/.test(pid)) return 'id=' + pid.slice(2)
  if (!numeric(cid) || !/^(id)?\d{1,12}$/.test(pid)) throw Error('题号无效')
  return pid.startsWith('id') ? 'id=' + pid.slice(2) : 'cid=' + cid + '&pid=' + pid
}

export function statement(html) {
  const $ = load(html)
  const main = $('#main').length ? $('#main') : $('body')
  const gid = html.match(/(?:status\.php\?problem_id=|problem-ajax\.php\?pid=)(\d+)/)?.[1]
  const turn = new Turndown({ codeBlockStyle: 'fenced', headingStyle: 'atx', br: '  ' })
  turn.keep(['sup', 'sub', 'table', 'u', 'math'])
  const images = []
  main.find('script[type^="math/tex"]').each((_, el) => {
    const mark = $(el).attr('type').includes('display') ? '$$' : '$'
    $(el).replaceWith($('<span>').text(mark + $(el).text() + mark))
  })
  main
    .find('script[type="text/markdown"]')
    .each((_, el) => $(el).replaceWith($('<div class="markdown-source">').text($(el).text())))
  main.find('script,style,form,button,iframe,object,.copy-btn,.copy-button,.ui.button,svg').remove()
  main.find('pre br').replaceWith('\n')
  main.find('pre').each((_, el) => {
    const pre = $(el)
    if (!pre.children('code').length) pre.html($('<code>').text(pre.text()))
  })
  const text = clean(main)
  const time = text.match(/(?:时间限制|Time Limit)\s*[:：]?\s*([\d.]+\s*(?:ms|s|秒|毫秒))/i)?.[1]
  const memory = text.match(/(?:内存限制|Memory Limit)\s*[:：]?\s*([\d.]+\s*(?:MB|KB|MiB|KiB))/i)?.[1]
  const title = clean(main.find('h1,h2').first())
    .replace(/^(?:问题\s*)?(?:\d+|[A-Z])\s*[.:：、-]\s*/, '')
    .replace(/\s*✦$/, '')
  function saveImage(source) {
    try {
      const src = new URL(source, base)
      if (src.origin === new URL(base).origin && /\.(png|webp|jpg|jpeg|gif|bmp)$/i.test(src.pathname)) {
        let index = images.indexOf(src.href)
        if (index < 0) index = images.push(src.href) - 1
        return 'oj-image-' + index
      }
    } catch {}
  }
  main.find('img').each((_, el) => {
    const img = $(el)
    const src = saveImage(img.attr('src'))
    if (src) {
      img.attr('src', src)
      return
    }
    img.replaceWith($('<span>').text('[外部图片未载入 ' + (img.attr('alt') || '') + ']'))
  })
  const sections = [],
    inputs = [],
    outputs = []
  function add(name, block) {
    if (!block.length) return
    name = name.replace(/复制.*|Copy.*/i, '').trim()
    if (
      /(?:样例|样本|示例|sample)/i.test(name) &&
      /输入|输出|input|output/i.test(name) &&
      !/输入.*输出|input.*output/i.test(name)
    ) {
      const samples = block.find('pre,textarea').addBack('pre,textarea')
      const group = /输入|input/i.test(name) ? inputs : outputs
      if (!inputs.length && !outputs.length) sections.push({ name: '样例', examples: [] })
      for (const el of samples.length ? samples : block) {
        const pre = $(el).clone()
        pre.find('br').replaceWith('\n')
        group.push(pre.text().replace(/^\r?\n|\r?\n$/g, ''))
      }
      return
    }
    const raw = block.find('textarea,.markdown-source,.md').addBack('textarea,.markdown-source,.md').first()
    let md
    if (raw.length && !raw.children().not('br').length && clean(raw) === clean(block)) {
      const source = raw.clone()
      source.find('br').replaceWith('\n')
      md = source.text()
    } else if (block.length === 1 && !block.children().length && !block.is('pre')) md = block.text()
    else {
      const wrapped = $('<div>').append(block.clone())
      const formulas = []
      const markup = wrapped
        .html()
        .replace(
          /\$\$[\s\S]*?\$\$|\$[^$\n]+?\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g,
          (part) => 'MATHPLACE' + (formulas.push(part) - 1) + 'END'
        )
      md = turn
        .turndown(markup)
        .replace(/MATHPLACE(\d+)END/g, (_, i) => load(formulas[i], null, false).text())
    }
    md = md.replace(
      /(!\[[^\]\n]*\]\()([^\s)]+)(?=[ )])/g,
      (_, head, src) => head + (/^oj-image-\d+$/.test(src) ? src : saveImage(src) || 'unavailable')
    )
    if (md.trim()) sections.push({ name, md: md.trim() })
  }
  main.find('h4.ui.header, h4.block, .panel-heading, h3.ui.attached.header').each((_, el) => {
    const h = $(el)
    if (h.parents('.panel-body,.content,#description').length) return
    const block = h.next().is('.ui.segment,.panel-body')
      ? h.next()
      : h.nextUntil(
          'h4.ui.header,h4.block,.panel-heading,h3.ui.attached.header,hr,#submit-buttons,.ui.buttons'
        )
    add(clean(h), block.length ? block : h.parent().next())
  })
  if (!sections.length) {
    for (const [name, sel] of Object.entries({
      题目描述: '#description',
      输入格式: '#input',
      输出格式: '#output',
      样例输入: '#sampleinput,#sample_input',
      样例输出: '#sampleoutput,#sample_output',
      提示: '#hint',
    }))
      add(name, main.find(sel))
  }
  // Older problems embed multiple sample pairs under headings inside #description.
  if (!inputs.length && !outputs.length) {
    const parser = new MarkdownIt()
    for (const { md } of sections) {
      if (!md) continue
      let group
      const tokens = parser.parse(md, {})
      const pairs = combinedSamples(tokens)
      if (pairs.length) {
        for (const pair of pairs) {
          inputs.push(pair.input)
          outputs.push(pair.output)
        }
        continue
      }
      for (const token of tokens) {
        if (token.type === 'inline' && token.content.length < 45) {
          const title = token.content
          if (/输入.*输出|input.*output/i.test(title)) group = null
          else if (/样例|示例|sample|^(输入|输出|input|output)\s*#?\d*$/i.test(title))
            group = /输入|input/i.test(title) ? inputs : /输出|output/i.test(title) ? outputs : null
        }
        if (group && ['fence', 'code_block'].includes(token.type)) {
          group.push(token.content.replace(/\n$/, ''))
          group = null
        }
      }
    }
  }
  const examples = sections.find((s) => s.examples)?.examples || []
  for (let i = 0; i < Math.max(inputs.length, outputs.length); i++)
    examples.push({ input: inputs[i] ?? '', output: outputs[i] ?? '' })
  if (!sections.some((s) => s.md)) throw Error('没有读到题面。请确认比赛已经开放，账号有查看权限。')
  // Imported Markdown often has a single container with headings and numbered
  // fences. Replace the fences only when every block maps to an example.
  const formatted = []
  for (const section of sections) {
    if (!section.md) {
      formatted.push(section)
      continue
    }
    const parser = new MarkdownIt()
    const tokens = parser.parse(section.md, {})
    const heads = tokens.filter((t) => t.type === 'heading_open' && ['h1', 'h2'].includes(t.tag))
    if (!heads.length) {
      formatted.push({ ...section, name: section.name || '题目描述' })
      continue
    }
    const lines = section.md.split('\n')
    const first = lines.slice(0, heads[0].map[0]).join('\n').trim()
    if (first) formatted.push({ name: section.name || '题目描述', md: first })
    heads.forEach((h, i) => {
      const name = tokens[tokens.indexOf(h) + 1].content
      const md = lines
        .slice(h.map[1], heads[i + 1]?.map[0])
        .join('\n')
        .trim()
      const blocks = parser.parse(md, {})
      const fences = blocks.filter((t) => t.type === 'fence' || t.type === 'code_block')
      const numbered = blocks.every(
        (t) =>
          ['paragraph_open', 'paragraph_close', 'fence', 'code_block'].includes(t.type) ||
          (t.type === 'inline' && /^(?:输入|输出|input|output)\s*#?\d*$/i.test(t.content))
      )
      if (
        /样例|sample/i.test(name) &&
        numbered &&
        examples.length &&
        fences.length === 2 * examples.length &&
        fences.every(
          (f, j) => f.content.trim() === examples[Math.floor(j / 2)][j % 2 ? 'output' : 'input'].trim()
        )
      ) {
        formatted.push({ name: '样例', examples })
      } else formatted.push({ name, md })
    })
  }
  return { title, time, memory, sections: formatted, gid, images, examples }
}
export const verdicts = [
  '等待评测',
  '等待重判',
  '编译中',
  '评测中',
  '答案正确',
  '格式错误',
  '答案错误',
  '时间超限',
  '内存超限',
  '输出超限',
  '运行错误',
  '编译错误',
  '编译成功',
  '运行完成',
  '等待人工确认',
]
function userRecords(html, who) {
  const $ = load(html),
    items = []
  $('table tr').each((_, el) => {
    const row = $(el),
      cols = row.find('td'),
      q = params(row.find('a[href*="problem.php"]').first())
    const userLink = row.find('a[href*="userinfo.php"], a[href*="contestrank.php"]').first()
    const uid =
      (userLink.length && (params(userLink).get('user') || params(userLink).get('user_id'))) ||
      clean(cols.eq(1))
    const sid = clean(cols.eq(0)).match(/^\d+/)?.[0]
    if (!numeric(sid) || uid.toLowerCase() !== who.toLowerCase()) return
    const code = row.find('[result]').attr('result')
    items.push({
      q,
      sid,
      label: verdicts[code] || clean(cols.eq(3)),
      date: clean(row).match(/\d{4}-\d\d-\d\d \d\d:\d\d(:\d\d)?/)?.[0],
    })
  })
  const more = $('a[href*="top="],a[href*="page="],a[href*="bottom="]')
    .toArray()
    .some(
      (el) =>
        /(?:下一页|下页|更早|Next|Older|^>+$|»)/i.test(clean($(el))) ||
        /status\.php.*(?:top|page|bottom)=\d+/.test($(el).attr('href'))
    )
  return {
    items: items.sort((a, b) => b.sid - a.sid),
    complete: !!$('table').length && !more && items.length < 20,
  }
}
function matchesSlot(q, p, gid) {
  if (q.has('cid')) return q.get('cid') === p.cid && q.get('pid') === p.pid
  return !!gid && q.get('id') === gid
}
export function records(html, who, p, gid) {
  return userRecords(html, who)
    .items.filter(({ q }) => matchesSlot(q, p, gid))
    .map(({ q, ...item }) => item)
}
export function contestProgress(html, who, slots, gids) {
  const { items, complete } = userRecords(html, who)
  const known = new Map(
    slots.map((p) => [p.pid, p.pid.startsWith('id') ? p.pid.slice(2) : gids.get(target(p))])
  )
  const mapped = items.every(({ q }) => slots.some((p) => matchesSlot(q, p, known.get(p.pid))))
  return Object.fromEntries(
    slots.map((p) => [
      p.pid,
      summarize(
        items.filter(({ q }) => matchesSlot(q, p, known.get(p.pid))),
        complete && mapped
      ),
    ])
  )
}
export function status(raw) {
  const [n, memory, time, , score] = raw.trim().split(',')
  if (!numeric(n) || !verdicts[n]) throw Error('暂时读不到评测结果，请稍后查看提交记录。')
  return {
    code: +n,
    label: verdicts[n],
    memory,
    time,
    score: score?.trim() && Number.isFinite(+score) ? +score : null,
    done: +n >= 4 && +n <= 11,
  }
}
export function details(raw) {
  const $ = load(raw)
  $('script,style').remove()
  const text = ($('pre,#errtxt,textarea').first().text() || $('body').text()).trim()
  const tests = []
  for (const line of text.split(/\r?\n/)) {
    const [file, size, result, memory, time] = line.split('|').map((x) => x.trim())
    if (/^[a-z0-9_.-]+$/i.test(file) && !/^(filename|-+)$/i.test(file) && result && time)
      tests.push({ file, size, result, memory, time })
  }
  return { tests, log: tests.length ? '' : text.slice(0, 6000) }
}
export function profile(html) {
  const $ = load(html)
  $('script,style').remove()
  const t = clean($('#main'))
  return {
    rank: t.match(/排名\s*[:：#]?\s*(\d+)/)?.[1],
    points: t.match(/(?:积分|分值|经验值|Score)\s*[:：]?\s*(\d+)/i)?.[1],
    solved: t.match(/通过\s*[:：]?\s*(\d+)/)?.[1],
  }
}
