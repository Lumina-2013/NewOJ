import { spawn } from 'node:child_process'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import http from 'node:http'
import { resolve } from 'node:path'
import { authenticate, matches, compare } from '../electron/update.mjs'

const root = resolve(import.meta.dirname, '..')
const serverDir = resolve(root, 'release')
const debugPort = 9466
const automatic = process.env.SMOKE_AUTO === '1'
const currentVersion = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8')).version
const exe = resolve(root, process.env.SMOKE_EXE || 'release/win-unpacked/NewOJ.exe')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const manifest = authenticate(await readFile(resolve(serverDir, 'newoj.json'), 'utf8'))
if (manifest.version !== currentVersion || !(await matches(resolve(serverDir, manifest.file), manifest)))
  throw Error('发布包与清单不匹配')
await mkdir(resolve(root, '.qa'), { recursive: true })
const userData = await mkdtemp(resolve(root, '.qa/check-'))
const local = resolve(userData, 'empty')
await mkdir(local)
const allowed = new Set(['newoj.json', 'latest.yml', manifest.file, manifest.file + '.blockmap'])
const mime = {
  '.yml': 'text/yaml',
  '.exe': 'application/octet-stream',
  '.blockmap': 'application/octet-stream',
}
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '')
  const file = resolve(serverDir, pathname || 'latest.yml')
  if (!allowed.has(pathname) || !existsSync(file)) {
    res.writeHead(404).end()
    return
  }
  const stat = statSync(file)
  const ext = pathname.slice(pathname.lastIndexOf('.'))
  const range = req.headers.range?.match(/bytes=(\d+)-(\d*)/)
  if (range) {
    const start = Number(range[1])
    const end = range[2] ? Number(range[2]) : stat.size - 1
    res.writeHead(206, {
      'Content-Type': mime[ext] || 'application/octet-stream',
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
    })
    createReadStream(file, { start, end }).pipe(res)
    return
  }
  res.writeHead(200, {
    'Content-Type': mime[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
  })
  if (req.method === 'HEAD') res.end()
  else createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const localUrl = 'http://127.0.0.1:' + server.address().port + '/'
await writeFile(
  resolve(userData, 'config.json'),
  JSON.stringify({ ...(automatic ? {} : { autoUpdate: false }), updateUrl: localUrl, updateMode: 'custom' })
)
const child = spawn(exe, ['--remote-debugging-port=' + debugPort], {
  cwd: root,
  stdio: 'ignore',
  env: {
    ...process.env,
    LOCALAPPDATA: userData,
    NEWOJ_USER_DATA: userData,
    NEWOJ_UPDATE_NO_PROMPT: '1',
    NEWOJ_UPDATE_LOCAL_DIR: local,
    NEWOJ_UPDATE_URL: localUrl,
  },
})
let exitCode = 0
let ws
try {
  let target
  for (let i = 0; i < 100; i++) {
    try {
      const list = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((r) => r.json())
      target = list.find((t) => t.type === 'page' && t.url.startsWith('app://'))
      if (target) break
    } catch {}
    await sleep(200)
  }
  if (!target) throw Error('没有找到应用页面')
  ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((res, rej) => {
    ws.onopen = res
    ws.onerror = rej
  })
  let id = 0
  const pending = new Map()
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data)
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id)
      pending.delete(message.id)
      if (message.error) reject(Error(message.error.message))
      else resolve(message.result)
    }
  }
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const current = ++id
      pending.set(current, { resolve, reject })
      ws.send(JSON.stringify({ id: current, method, params }))
    })
  const evaluate = (expression) =>
    send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }).then((result) => {
      if (result.exceptionDetails)
        throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
      return result.result.value
    })

  for (let i = 0; i < 60; i++) {
    if (await evaluate('!!window.newojDesktop')) break
    await sleep(100)
  }
  const installed = await evaluate('window.newojDesktop.version')
  console.log('NewOJ', installed, '->', currentVersion)
  if (automatic) {
    if (!(await evaluate('window.newojDesktop.autoUpdate'))) throw Error('初始自动更新开关为关闭')
    console.log('等待启动后自动检查，不调用手动检查')
  } else await evaluate('window.newojDesktop.checkForUpdates()')
  let state
  const expected = compare(currentVersion, installed) > 0 ? 'downloaded' : 'current'
  for (let i = 0; i < 300; i++) {
    await sleep(200)
    state = await evaluate('window.newojDesktop.getUpdateState()')
    if ([expected, 'error'].includes(state.phase)) break
  }
  console.log('Check:', state)
  if (state.phase !== expected || state.version !== currentVersion) throw Error('未识别到签名版本')
  if (expected === 'downloaded') {
    await sleep(450)
    if (!(await evaluate("!!document.querySelector('.update-card .update-install')")))
      throw Error('更新按钮未显示')
    await evaluate("document.querySelector('.update-card .update-later').click()")
    await sleep(500)
    await evaluate('window.newojDesktop.checkForUpdates()')
    await sleep(450)
    if (!(await evaluate("!!document.querySelector('.update-card')"))) throw Error('未恢复更新卡片')
    console.log('安装提示、稍后和重新显示验证通过')
  } else {
    await send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: ',',
      code: 'Comma',
      modifiers: 2,
      windowsVirtualKeyCode: 188,
    })
    await send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: ',',
      code: 'Comma',
      modifiers: 2,
      windowsVirtualKeyCode: 188,
    })
    await sleep(500)
    await evaluate("document.querySelectorAll('.pref-nav button')[2].click()")
    await sleep(500)
    if (!(await evaluate("document.querySelectorAll('.pref-body select option').length===4")))
      throw Error('未显示更新线路')
    if (!(await evaluate("document.querySelector('.release-dir input').clientWidth>180")))
      throw Error('更新目录输入框宽度不足')
    const shot = await send('Page.captureScreenshot', { format: 'png' })
    await writeFile(resolve(root, '.qa/settings.png'), Buffer.from(shot.data, 'base64'))
    for (const mode of ['auto', 'relay', 'direct', 'custom']) {
      await evaluate(
        "(()=>{ const el=document.querySelector('.pref-body select');el.value='" +
          mode +
          "';el.dispatchEvent(new Event('change',{bubbles:true})) })()"
      )
      await sleep(100)
      const changed = await evaluate('window.newojDesktop.getUpdateState()')
      if (changed.mode !== mode) throw Error('无法切换到 ' + mode)
    }
    console.log('四种线路切换成功')
  }
} catch (error) {
  console.error(error)
  exitCode = 1
} finally {
  ws?.close()
  child.kill()
  server.close()
  process.exitCode = exitCode
}
