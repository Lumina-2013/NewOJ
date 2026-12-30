import { createHash, createPublicKey, verify } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, mkdir, open, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import pinned from './update-public.json' with { type: 'json' }

const publicKey = createPublicKey({ key: Buffer.from(pinned.key, 'base64'), format: 'der', type: 'spki' })
const repo = 'Lumina-2013/NewOJ'
const releases = 'https://github.com/' + repo + '/releases'
const api = 'https://api.github.com/repos/' + repo + '/releases/latest'
const relays = ['https://ghproxy.net/', 'https://gh-proxy.com/']
const validVersion = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/
export const modes = ['auto', 'relay', 'direct', 'custom']
export function compare(a, b) {
  const x = a.split('.').map(Number),
    y = b.split('.').map(Number)
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}
export function authenticate(raw, key = publicKey) {
  if (typeof raw !== 'string' || raw.length > 16384) throw Error('更新清单格式错误')
  const envelope = JSON.parse(raw)
  const payload = Buffer.from(envelope.payload, 'base64')
  if (!verify('sha256', payload, key, Buffer.from(envelope.signature, 'base64')))
    throw Error('更新清单签名无效')
  const m = JSON.parse(payload.toString('utf8'))
  if (
    m.product !== 'NewOJ-win-x64' ||
    typeof m.version !== 'string' ||
    !validVersion.test(m.version) ||
    m.file !== 'NewOJ-Setup-' + m.version + '-x64.exe' ||
    !Number.isSafeInteger(m.size) ||
    m.size <= 0 ||
    m.size > 800 * 1024 * 1024 ||
    typeof m.sha512 !== 'string' ||
    !/^[A-Za-z0-9+/]{86}==$/.test(m.sha512)
  )
    throw Error('无效的更新版本')
  return { ...m, raw }
}
export function customBase(value) {
  if (!value?.trim()) return ''
  let u
  try {
    u = new URL(value.trim())
  } catch {
    throw Error('请输入完整的 HTTPS 更新目录')
  }
  if (
    (u.protocol !== 'https:' &&
      !(u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname))) ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.href.length > 500
  )
    throw Error('更新目录需使用 HTTPS，且不能包含密码、查询参数或片段')
  return u.href.replace(/\/+$/, '') + '/'
}
export function routes(mode = 'auto', custom = '') {
  const list = []
  if (custom && (mode === 'auto' || mode === 'custom')) {
    const dir = customBase(custom)
    list.push({ name: '自建源', manifest: dir + 'newoj.json', asset: (m) => dir + m.file })
  }
  const github = (prefix, name) => ({
    name,
    manifest: prefix + releases + '/latest/download/newoj.json',
    asset: (m) => prefix + releases + '/download/v' + m.version + '/' + m.file,
  })
  if (mode === 'relay' || mode === 'auto') {
    for (const prefix of relays) list.push(github(prefix, new URL(prefix).hostname))
  }
  if (mode === 'direct' || mode === 'auto') {
    list.push(github('', 'GitHub'), { ...github('', 'GitHub API'), api })
  }
  return list
}
async function smallFile(path) {
  const info = await lstat(path)
  if (!info.isFile() || info.size > 16384) throw Error('更新清单文件异常')
  return readFile(path, 'utf8')
}
async function getText(fetcher, url, signal, limit = 16384) {
  const res = await fetcher(url, {
    signal,
    cache: 'no-store',
    credentials: 'omit',
    headers: { 'Cache-Control': 'no-cache' },
  })
  if (!res.ok || !res.body || Number(res.headers.get('content-length')) > limit) {
    await res.body?.cancel()
    throw Error('更新源不可用')
  }
  const buffers = []
  let length = 0
  for await (const part of res.body) {
    length += part.length
    if (length > limit) throw Error('更新清单过大')
    buffers.push(part)
  }
  return Buffer.concat(buffers).toString('utf8')
}
async function probe(route, fetcher, key, signal, timeout) {
  const timed = AbortSignal.any([signal, AbortSignal.timeout(timeout)])
  let url = route.manifest,
    tag
  if (route.api) {
    tag = JSON.parse(await getText(fetcher, api, timed, 524288)).tag_name
    if (!tag?.startsWith('v') || !validVersion.test(tag.slice(1))) throw Error('无法识别发布版本')
    url = releases + '/download/' + tag + '/newoj.json'
  }
  const m = authenticate(await getText(fetcher, url, timed), key)
  if (tag && tag !== 'v' + m.version) throw Error('版本不匹配')
  return { ...m, route }
}
export async function matches(file, m) {
  try {
    const stat = await lstat(file)
    if (!stat.isFile() || stat.size !== m.size) return false
    const hash = createHash('sha512')
    for await (const part of createReadStream(file)) hash.update(part)
    return hash.digest('base64') === m.sha512
  } catch {
    return false
  }
}
async function remove(file) {
  try {
    await unlink(file)
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
}
// The quickest metadata endpoint can still be very slow for the binary.
// Test only a small range of large assets, cancel the other streams as soon as one succeeds.
async function selectDownload(urls, m, fetcher, signal) {
  if (urls.size < 2 || m.size < 1024 * 1024) return urls
  const control = new AbortController()
  const combined = AbortSignal.any([signal, control.signal, AbortSignal.timeout(7000)])
  try {
    const first = await Promise.any(
      [...urls.keys()].map(async (url) => {
        const r = await fetcher(url, {
          signal: combined,
          credentials: 'omit',
          cache: 'no-store',
          headers: { Range: 'bytes=0-65535' },
        })
        if (r.status !== 206 || r.headers.get('content-range') !== 'bytes 0-65535/' + m.size) {
          await r.body?.cancel()
          throw Error('无法预览文件')
        }
        let n = 0
        for await (const chunk of r.body) {
          n += chunk.length
          if (n > 65536) throw Error('文件分段过大')
        }
        if (n !== 65536) throw Error('下载预览不完整')
        return url
      })
    )
    return new Map([[first, urls.get(first)], ...urls])
  } catch {
    return urls
  } finally {
    control.abort()
  }
}
async function transfer({ file, url, manifest: m, fetcher, signal, stallMs, onBytes, tryAlternative }) {
  let offset = 0
  try {
    const info = await lstat(file)
    if (!info.isFile()) throw Error('缓存路径异常')
    offset = info.size
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  if (offset === m.size && (await matches(file, m))) return
  if (offset >= m.size) {
    await remove(file)
    offset = 0
  }
  const controller = new AbortController()
  const combined = AbortSignal.any([controller.signal, signal, AbortSignal.timeout(90 * 60 * 1000)])
  let timer, handle
  function arm() {
    clearTimeout(timer)
    timer = setTimeout(() => controller.abort(), stallMs)
  }
  try {
    arm()
    const res = await fetcher(url, {
      cache: 'no-store',
      credentials: 'omit',
      signal: combined,
      headers: offset ? { Range: 'bytes=' + offset + '-' } : {},
    })
    if (
      !res.body ||
      ![200, 206].includes(res.status) ||
      /text\/html|application\/json/i.test(res.headers.get('content-type') || '')
    )
      throw Error('下载源返回异常')
    if (res.status === 206) {
      if (res.headers.get('content-range') !== 'bytes ' + offset + '-' + (m.size - 1) + '/' + m.size)
        throw Error('断点续传范围不匹配')
    } else offset = 0
    const length = res.headers.get('content-length')
    if (length !== null && Number(length) !== m.size - offset) throw Error('文件大小与清单不符')
    if (
      res.status === 200 &&
      offset === 0 &&
      tryAlternative &&
      (await lstat(file).catch(() => null))?.size > 0
    )
      throw Error('该线路无法续传')
    handle = await open(file, offset ? 'a' : 'w', 0o600)
    let startTime = Date.now(),
      startOffset = offset
    for await (const part of res.body) {
      combined.throwIfAborted()
      arm()
      if (offset + part.length > m.size) throw Error('文件超出清单大小')
      await handle.writeFile(part)
      offset += part.length
      onBytes(offset)
      const elapsed = Date.now() - startTime
      if (tryAlternative && elapsed >= 22000) {
        if (m.size - offset > 4 * 1024 * 1024 && ((offset - startOffset) * 1000) / elapsed < 96 * 1024)
          throw Error('切换到更快的线路')
        startOffset = offset
        startTime = Date.now()
      }
    }
    if (offset !== m.size) throw Error('连接中断')
    await handle.sync()
  } finally {
    clearTimeout(timer)
    controller.abort()
    await handle?.close()
  }
  if (!(await matches(file, m))) {
    await remove(file)
    throw Error('安装包校验未通过')
  }
}

// All channels (including removable media and the on-disk cache) use the same trust root.
// Files from the user's downloads directory are never executed in place.
export async function checkUpdate({
  current,
  cache,
  sources,
  localDirs = [],
  fetcher = fetch,
  key = publicKey,
  signal = new AbortController().signal,
  report = () => {},
  timeout = 12000,
  stallMs = 20000,
  onlyLocal = false,
}) {
  report({ phase: 'checking', percent: 0, version: '', source: '', message: '' })
  await mkdir(cache, { recursive: true })
  // Only discard obsolete installers inside our own update cache after a successful upgrade.
  for (const name of await readdir(cache)) {
    const version = /^NewOJ-Setup-(\d+\.\d+\.\d+)-x64\.exe(?:\.part)?$/.exec(name)?.[1]
    if (version && validVersion.test(version) && compare(version, current) <= 0)
      await remove(join(cache, name)).catch(() => {})
  }
  const good = []
  const local = []
  const checks = sources.map(async (route) => {
    try {
      good.push(await probe(route, fetcher, key, signal, timeout))
    } catch {}
  })
  for (const dir of onlyLocal ? localDirs : [cache, ...localDirs]) {
    try {
      const m = authenticate(await smallFile(join(dir, 'newoj.json')), key)
      if (compare(m.version, current) > 0 && (await matches(join(dir, m.file), m))) local.push({ ...m, dir })
    } catch {}
  }
  await Promise.all(checks)
  signal.throwIfAborted()
  const latest = [...good, ...local].sort((a, b) => compare(b.version, a.version))[0]
  if (!latest)
    throw Error(
      onlyLocal
        ? '请在同一文件夹放入新版 EXE 和对应的 newoj.json 签名清单。'
        : '所有线路均未取得有效签名清单，请检查网络或尝试其他线路。'
    )
  if (compare(latest.version, current) <= 0) {
    report({
      phase: 'current',
      source: latest.route.name,
      version: current,
      checked: Date.now(),
      message: '已是最新版本',
    })
    return null
  }
  const target = join(cache, latest.file)
  const part = target + '.part'
  const notify = (source, percent) =>
    report({ phase: 'downloading', source, version: latest.version, percent, checked: Date.now() })
  let origin = '已校验缓存'
  if (!(await matches(target, latest))) {
    const { copyFile } = await import('node:fs/promises')
    let ready = false
    for (const dir of new Set([...localDirs, ...local.map((x) => x.dir)])) {
      const src = join(dir, latest.file)
      if (src === target || !(await matches(src, latest))) continue
      await remove(part)
      await copyFile(src, part)
      if (await matches(part, latest)) {
        ready = true
        origin = '本地安装包'
        break
      }
      await remove(part)
    }
    const urls = new Map()
    for (const route of [...good.filter((m) => m.sha512 === latest.sha512).map((m) => m.route), ...sources]) {
      const url = route.asset(latest)
      if (!urls.has(url)) urls.set(url, route.name)
    }
    const ordered = ready ? urls : await selectDownload(urls, latest, fetcher, signal)
    for (let round = 0; !ready && round < 2; round++) {
      for (const [url, source] of ordered) {
        signal.throwIfAborted()
        let percent = -1
        notify(source, 0)
        try {
          await transfer({
            file: part,
            url,
            manifest: latest,
            tryAlternative: round === 0 && urls.size > 1,
            fetcher,
            signal,
            stallMs,
            onBytes: (n) => {
              const next = Math.min(99, Math.floor((n / latest.size) * 100))
              if (next !== percent) {
                percent = next
                notify(source, percent)
              }
            },
          })
          origin = source
          ready = true
          break
        } catch (e) {
          signal.throwIfAborted()
          if (e.code === 'ENOSPC') throw Error('磁盘空间不足，请释放空间后重试。')
        }
      }
    }
    if (!ready) throw Error('下载中断或文件校验失败，已保留可续传的进度。')
    signal.throwIfAborted()
    await rename(part, target)
  }
  await writeFile(join(cache, 'newoj.json'), latest.raw, 'utf8')
  return { file: target, raw: latest.raw, version: latest.version, source: origin }
}

export async function verifyReady(update, current) {
  const manifest = authenticate(update.raw)
  return (
    manifest.version === update.version &&
    compare(manifest.version, current) > 0 &&
    (await matches(update.file, manifest))
  )
}
