import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { authenticate, checkUpdate, customBase, routes } from '../electron/update.mjs'
const { privateKey, publicKey: key } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const data = Buffer.from('newoj-test-download-content')
const file = 'NewOJ-Setup-1.2.0-x64.exe'
function signed(version = '1.2.0', options = {}) {
  const payload = Buffer.from(
    JSON.stringify({
      product: 'NewOJ-win-x64',
      version,
      file: 'NewOJ-Setup-' + version + '-x64.exe',
      sha512: createHash('sha512').update(data).digest('base64'),
      size: data.length,
      ...options,
    })
  )
  return JSON.stringify({
    payload: payload.toString('base64'),
    signature: sign('sha256', payload, privateKey).toString('base64'),
  })
}
const raw = signed()
test('清单响应快的线路不一定适合下载，优先使用通过分段测速的线路', async (t) => {
  const options = await fixture(t)
  const body = Buffer.alloc(1024 * 1024 + 1, 34)
  const metadata = signed('1.2.0', {
    sha512: createHash('sha512').update(body).digest('base64'),
    size: body.length,
  })
  let reads = 0
  const res = await checkUpdate({
    ...options,
    fetcher: async (url, { headers }) => {
      if (url.endsWith('.json')) return new Response(metadata)
      if (headers.Range === 'bytes=0-65535') {
        if (url.includes('ghproxy.net')) return new Response('blocked', { status: 503 })
        return new Response(body.subarray(0, 65536), {
          status: 206,
          headers: { 'Content-Range': 'bytes 0-65535/' + body.length },
        })
      }
      reads++
      assert.ok(url.includes('gh-proxy.com'))
      return new Response(body)
    },
  })
  assert.equal(reads, 1)
  assert.equal(res.source, 'gh-proxy.com')
})
async function fixture(t) {
  const cache = await mkdtemp(join(tmpdir(), 'newoj-update-'))
  t.after(() => rm(cache, { recursive: true, force: true }))
  return { key, cache, current: '1.1.1', sources: routes('relay'), timeout: 200 }
}
test('签名、版本、产品和固定文件名均受验证', () => {
  assert.throws(() => authenticate(raw))
  assert.throws(() =>
    authenticate(JSON.stringify({ ...JSON.parse(raw), payload: JSON.parse(signed('1.2.1')).payload }), key)
  )
  for (const m of [{ file: '../app.exe' }, { version: 'v1.2.0' }, { size: 0 }, { product: 'other' }])
    assert.throws(() => authenticate(signed('1.2.0', m), key))
  assert.equal(authenticate(raw, key).file, file)
})
test('自建源需要安全目录，自动模式同时保留默认来源', () => {
  for (const url of ['http://site.cn', 'file:///a', 'https://user:pwd@host', 'https://host?a=1'])
    assert.throws(() => customBase(url))
  assert.equal(routes('auto', 'https://site.cn/oj')[0].manifest, 'https://site.cn/oj/newoj.json')
  assert.equal(routes('custom', 'https://site.cn/oj').length, 1)
  assert.equal(routes('auto').length, 4)
})
test('GitHub 直连不可达、第一条加速线路滞后，选用第二条的新版本', async (t) => {
  const options = await fixture(t)
  const result = await checkUpdate({
    ...options,
    sources: routes(),
    fetcher: async (url) => {
      if (!url.startsWith('https://gh')) throw Error('blocked')
      if (url.endsWith('.json')) return new Response(url.includes('ghproxy.net') ? signed('1.1.1') : raw)
      assert.ok(url.includes('gh-proxy.com') && url.endsWith('/v1.2.0/' + file))
      return new Response(data)
    },
  })
  assert.deepEqual(await readFile(result.file), data)
})
test('连接中断后跨线路断点续传', async (t) => {
  let count = 0
  const result = await checkUpdate({
    ...(await fixture(t)),
    fetcher: async (url, opt) => {
      if (url.endsWith('.json')) return new Response(raw)
      if (!count++) return new Response(data.subarray(0, 9))
      assert.equal(opt.headers.Range, 'bytes=9-')
      return new Response(data.subarray(9), {
        status: 206,
        headers: { 'Content-Range': 'bytes 9-' + (data.length - 1) + '/' + data.length },
      })
    },
  })
  assert.deepEqual(await readFile(result.file), data)
  assert.equal(count, 2)
})
test('同大小损坏包被丢弃，另一条线路提供完整包', async (t) => {
  let count = 0
  const result = await checkUpdate({
    ...(await fixture(t)),
    fetcher: async (url) =>
      new Response(url.endsWith('.json') ? raw : count++ ? data : Buffer.alloc(data.length)),
  })
  assert.equal(count, 2)
  assert.deepEqual(await readFile(result.file), data)
})
test('本地目录无签名或哈希错误不安装，完整离线包复制到缓存', async (t) => {
  const options = await fixture(t)
  const dir = join(options.cache, 'local')
  await mkdir(dir)
  const offline = () => checkUpdate({ ...options, sources: [], onlyLocal: true, localDirs: [dir] })
  await writeFile(join(dir, file), data)
  await assert.rejects(offline)
  await writeFile(join(dir, 'newoj.json'), raw)
  await writeFile(join(dir, file), Buffer.alloc(data.length))
  await assert.rejects(offline)
  await writeFile(join(dir, file), data)
  const result = await offline()
  assert.equal(result.file, join(options.cache, file))
  assert.deepEqual(await readFile(result.file), data)
})
test('所有更新源不可用时显示失败，不误报已是最新版', async (t) => {
  await assert.rejects(
    checkUpdate({ ...(await fixture(t)), fetcher: async () => new Response('<html>') }),
    /线路/
  )
})
test('API 解析发布标签并禁止降级', async (t) => {
  const events = []
  const result = await checkUpdate({
    ...(await fixture(t)),
    sources: routes('direct').filter((r) => r.api),
    report: (x) => events.push(x),
    fetcher: async (url) =>
      new Response(url.includes('api.github') ? '{"tag_name":"v1.1.0"}' : signed('1.1.0')),
  })
  assert.equal(result, null)
  assert.equal(events.at(-1).phase, 'current')
})
test('清单超时后用可达线路，下载卡住则自动切换', async (t) => {
  const options = await fixture(t)
  let tries = 0
  const hang = (signal) =>
    new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
  const keepAlive = setTimeout(() => {}, 1200)
  try {
    const result = await checkUpdate({
      ...options,
      timeout: 35,
      stallMs: 35,
      fetcher: async (url, { signal }) => {
        if (url.endsWith('.json')) return url.includes('ghproxy.net') ? hang(signal) : new Response(raw)
        return tries++ ? new Response(data) : hang(signal)
      },
    })
    assert.equal(result.version, '1.2.0')
    assert.equal(tries, 2)
  } finally {
    clearTimeout(keepAlive)
  }
})
