// Parsing helpers for Tampermonkey-style userscripts. Scripts carrying a
// ==UserScript== header are hosted in background browser pages instead of a
// Node.js child process, because they rely on DOM and GM_* browser APIs.

export function isUserscript(code) {
  return /\/\/\s*==UserScript==/.test(String(code || '').slice(0, 8192))
}

export function parseUserscript(code) {
  const text = String(code || '')
  const start = text.search(/\/\/\s*==UserScript==/)
  if (start === -1) return null
  const tail = text.slice(start)
  const end = tail.search(/\/\/\s*==\/UserScript==/)
  const header = end === -1 ? tail.slice(0, 20000) : tail.slice(0, end)
  const meta = {
    name: '',
    namespace: '',
    version: '',
    runAt: 'document-end',
    matches: [],
    includes: [],
    excludes: [],
    grants: [],
  }
  for (const line of header.split(/\r?\n/)) {
    const m = line.match(/^\s*\/\/\s*@([\w:-]+)(?:\s+(.*?))?\s*$/)
    if (!m) continue
    const key = m[1]
    const value = (m[2] || '').trim()
    if (!value) continue
    if (key === 'match') meta.matches.push(value)
    else if (key === 'include') meta.includes.push(value)
    else if (key === 'exclude') meta.excludes.push(value)
    else if (key === 'grant') meta.grants.push(value)
    else if (key === 'run-at') meta.runAt = value
    else if (key === 'name' && !meta.name) meta.name = value
    else if (key === 'namespace' && !meta.namespace) meta.namespace = value
    else if (key === 'version' && !meta.version) meta.version = value
  }
  return meta
}

function wildcardRegex(pattern) {
  const escaped = String(pattern)
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
  return new RegExp('^' + escaped + '$')
}

function urlFromPattern(pattern) {
  let text = String(pattern || '').trim()
  if (!text) return ''
  if (/^[a-z]+:\/\//i.test(text) && !text.startsWith('*://')) {
    // Explicit http(s) pattern.
    if (!/^https?:\/\//i.test(text)) return ''
  } else if (text.startsWith('*://')) {
    text = 'https://' + text.slice(4)
  } else {
    return ''
  }
  try {
    const scheme = text.slice(0, text.indexOf('://'))
    const rest = text.slice(text.indexOf('://') + 3)
    const slash = rest.indexOf('/')
    let host = slash === -1 ? rest : rest.slice(0, slash)
    let path = slash === -1 ? '/' : rest.slice(slash)
    if (!host || host === '*' || (host.includes('*') && !host.startsWith('*.'))) return ''
    host = host.replace(/^\*\./, '')
    if (host.includes('*')) return ''
    const wild = path.indexOf('*')
    if (wild !== -1) path = path.slice(0, wild)
    if (!path.startsWith('/')) path = '/' + path
    if (!path) path = '/'
    const url = new URL(scheme + '://' + host + path)
    if (!['http:', 'https:'].includes(url.protocol)) return ''
    return url.href
  } catch {
    return ''
  }
}

// Turn @match/@include entries into page URLs to open for a background script.
export function userscriptUrls(meta, limit = 3) {
  if (!meta) return []
  const sources = [...meta.matches, ...meta.includes]
  const excludes = meta.excludes.map(wildcardRegex)
  const urls = []
  for (const pattern of sources) {
    const url = urlFromPattern(pattern)
    if (!url) continue
    if (excludes.some((rx) => rx.test(url))) continue
    if (!urls.includes(url)) urls.push(url)
    if (urls.length >= limit) break
  }
  return urls
}

// Check the committed document URL, including redirects. Host wildcards never
// cross a path boundary, and a fragment does not change a script's scope.
export function matchesPage(meta, address) {
  let url
  try {
    url = new URL(address)
  } catch {
    return false
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) return false
  function matches(pattern) {
    const parts = pattern.match(/^(https?|\*):\/\/([^/]+)(\/.*)?$/i)
    if (!parts) return false
    const [, scheme, domain, path = '/*'] = parts
    if (scheme !== '*' && scheme.toLowerCase() + ':' !== url.protocol) return false
    const host = domain.toLowerCase()
    const actual = host.includes(':') ? url.host : url.hostname
    const ok =
      host === '*' ||
      host === actual ||
      (host.startsWith('*.') && (actual === host.slice(2) || actual.endsWith(host.slice(1))))
    return ok && wildcardRegex(path).test(url.pathname + url.search)
  }
  return [...meta.matches, ...meta.includes].some(matches) && !meta.excludes.some(matches)
}
