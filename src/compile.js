import { createCompiler } from '@live-codes/clang-wasm'
let compiler, previous
// Only wrap the compiler's own asset requests in this isolated worker. Cache completed
// archives by their build receipt, so changing compiler versions invalidates them.
async function loadCompiler(lang, baseUrl) {
  const rawFetch = self.fetch.bind(self)
  const bin = new URL('bin/', baseUrl).href
  const files = await rawFetch(new URL('asset-receipts.json', baseUrl)).then((r) => r.json())
  const total = Object.entries(files).reduce((n, [key, f]) => n + (key.startsWith('bin/') ? f.bytes : 0), 0)
  let received = 0,
    last = -1
  function advance(bytes) {
    received += bytes
    const percent = Math.min(100, Math.floor((100 * received) / total))
    if (last !== percent) {
      self.postMessage({ progress: percent, total })
      last = percent
    }
  }
  let cache
  try {
    cache = await caches.open('newoj-compiler-v1')
  } catch {}
  self.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, self.location.href)
    const file = files['bin/' + url.pathname.split('/').pop()]
    if (!url.href.startsWith(bin) || !file) return rawFetch(input, init)
    const key = new URL(url)
    key.searchParams.set('version', file.sha256)
    const hit = await cache?.match(key).catch(() => null)
    if (hit) {
      advance(file.bytes)
      return hit
    }
    const response = await rawFetch(input, { ...init, cache: 'force-cache' })
    if (!response.ok || !response.body) return response
    const reader = response.body.getReader()
    const chunks = []
    let bytes = 0
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      chunks.push(value)
      advance(value.byteLength)
      bytes += value.byteLength
    }
    const blob = new Blob(chunks, { type: 'application/gzip' })
    if (bytes === file.bytes) await cache?.put(key, new Response(blob)).catch(() => {})
    return new Response(blob)
  }
  try {
    return await createCompiler(lang, {
      baseUrl: new URL(baseUrl),
      std: lang === 'cpp' ? 'gnu++17' : 'gnu17',
    })
  } finally {
    self.fetch = rawFetch
  }
}
self.onmessage = async ({ data: { lang, source, input, baseUrl } }) => {
  try {
    if (!compiler || previous !== lang) {
      compiler = await loadCompiler(lang, baseUrl)
      previous = lang
    }
    self.postMessage({ ready: true })
    // libc++ doesn't provide GCC's umbrella header.
    if (lang === 'cpp')
      source = source.replace(
        /^\s*#\s*include\s*[<"]bits\/stdc\+\+\.h[>"]/gm,
        'iostream algorithm vector map set string array cmath cstdio cstdlib cstring queue stack numeric utility limits functional tuple iomanip sstream bitset cstdint climits unordered_map unordered_set random iterator deque list cassert'
          .split(' ')
          .map((s) => '#include <' + s + '>')
          .join('\n') + '\n#line 2'
      )
    const { stdout, errors, exitCode, stderr } = await compiler.run(source, input + '\n')
    self.postMessage({
      out: stdout.slice(0, 30000),
      error: errors.length
        ? errors.join('\n').slice(0, 5000)
        : exitCode
          ? stderr || '退出码 ' + exitCode
          : '',
    })
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
