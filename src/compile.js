import { createToolchain } from '@live-codes/clang-wasm/toolchain'
import { createRunner } from './runner.js'
let run
// Only wrap the compiler's own asset requests in this isolated worker. Cache completed
// archives by their build receipt, so changing compiler versions invalidates them.
async function loadCompiler(baseUrl) {
  const rawFetch = self.fetch.bind(self)
  const actual = new URL(baseUrl)
  const hosted = actual.protocol === 'http:' || actual.protocol === 'https:'
  // The compiler runtime only accepts http(s) base URLs. Desktop builds serve files from
  // the app:// scheme, so map a virtual http origin back to the bundled files in self.fetch.
  const virtual = hosted
    ? actual
    : new URL('http://newoj.local' + actual.pathname + actual.search)
  const bin = new URL('bin/', actual).href
  const files = await rawFetch(new URL('asset-receipts.json', actual)).then((r) => r.json())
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
  function translate(url) {
    if (hosted) return url
    if (url.origin !== virtual.origin || !url.pathname.startsWith(virtual.pathname)) return url
    const mapped = new URL(url.href.slice(virtual.href.length), actual.href)
    if (url.search) mapped.search = url.search
    return mapped
  }
  let cache
  try {
    cache = await caches.open('newoj-compiler-v1')
  } catch {}
  async function forward(url, init, mapped) {
    const response = await rawFetch(url, init)
    if (hosted || !mapped) return response
    // The runtime rejects a response whose final URL differs from its virtual http URL.
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    })
  }
  self.fetch = async (input, init) => {
    const requested = new URL(input instanceof Request ? input.url : input, self.location.href)
    const url = translate(requested)
    const file = files['bin/' + url.pathname.split('/').pop()]
    if (!url.href.startsWith(bin) || !file) return forward(url, init, url !== requested)
    const key = hosted ? new URL(url) : new URL(url.href.slice(actual.href.length), virtual.href)
    key.searchParams.set('version', file.sha256)
    const hit = await cache?.match(key).catch(() => null)
    if (hit) {
      advance(file.bytes)
      return hit
    }
    const assetUrl = new URL(url)
    assetUrl.searchParams.set('v', file.sha256)
    const response = await rawFetch(assetUrl, { ...init, cache: 'force-cache' })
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
    return await createToolchain({ baseUrl: virtual })
  } finally {
    if (hosted) self.fetch = rawFetch
  }
}
self.onmessage = async ({ data: { lang, source, input, baseUrl } }) => {
  try {
    if (!run) run = createRunner(await loadCompiler(baseUrl), (phase) => self.postMessage({ phase }))
    // libc++ doesn't provide GCC's umbrella header.
    if (lang === 'cpp')
      source = source.replace(
        /^\s*#\s*include\s*[<"]bits\/stdc\+\+\.h[>"]/gm,
        'iostream algorithm vector map set string array cmath cstdio cstdlib cstring queue stack numeric utility limits functional tuple iomanip sstream bitset cstdint climits unordered_map unordered_set random iterator deque list cassert'
          .split(' ')
          .map((s) => '#include <' + s + '>')
          .join('\n') + '\n#line 2'
      )
    self.postMessage(await run(lang, source, input))
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
