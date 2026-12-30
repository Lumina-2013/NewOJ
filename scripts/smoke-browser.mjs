import { spawn } from 'node:child_process'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const userData = resolve(root, '.smoke-browser-data')
const port = 4321
const debugPort = 9224
const url = `http://127.0.0.1:${port}/`
const electron = resolve(root, 'node_modules/electron/dist/electron.exe')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function waitFetch(url, timeout = 15000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    try {
      const response = await fetch(url)
      if (response.ok) return response
    } catch {}
    await sleep(200)
  }
  throw Error('等待服务超时: ' + url)
}
async function waitGone(url, timeout = 8000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    try {
      await fetch(url)
    } catch {
      return true
    }
    await sleep(200)
  }
  return false
}
async function waitTarget(debugPort, timeout = 15000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    try {
      const list = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((r) => r.json())
      const page = list.find((t) => t.type === 'page' && t.url.startsWith('app://'))
      if (page) return page
    } catch {}
    await sleep(200)
  }
  throw Error('没有找到应用页面')
}
async function connect(debugPort) {
  const target = await waitTarget(debugPort)
  const ws = new WebSocket(target.webSocketDebuggerUrl)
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
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (result.exceptionDetails)
      throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
    return result.result.value
  }
  return { send, evaluate, close: () => ws.close() }
}

const env = {
  ...process.env,
  NEWOJ_USER_DATA: userData,
  NEWOJ_NO_BROWSER: '1',
  NEWOJ_BROWSER_PORT: String(port),
}
const packaged = !!process.env.SMOKE_PACKAGED
const executable = packaged ? resolve(root, 'release/win-unpacked/NewOJ.exe') : electron
const args = packaged ? [] : ['.']

let child
let exitCode = 0
try {
  await rm(userData, { recursive: true, force: true })
  await mkdir(userData, { recursive: true })

  // 1. Enable browser mode from the desktop settings UI.
  child = spawn(executable, [...args, `--remote-debugging-port=${debugPort}`], {
    cwd: root,
    env,
    stdio: 'ignore',
  })
  let page = await waitTarget(debugPort)
  console.log('desktop window:', page.url)
  const client = await connect(debugPort)
  for (let i = 0; i < 60; i++) {
    if (await client.evaluate(`!!document.querySelector('.headSettings')`)) break
    await sleep(200)
  }
  await client.evaluate(`document.querySelector('.headSettings').click()`)
  await sleep(300)
  const clicked = await client.evaluate(`(() => {
    const row = [...document.querySelectorAll('dialog .settings label')].find((el) => el.innerText.includes('浏览器模式'))
    if (!row) return 'missing'
    const box = row.querySelector('input[type=checkbox]')
    box.click()
    return box.checked
  })()`)
  console.log('checked browser mode option:', clicked)
  const response = await waitFetch(url)
  const html = await response.text()
  console.log('browser index served:', html.includes('NewOJ'))
  await sleep(500)
  console.log('window closed, process alive:', child.exitCode === null)
  if (child.exitCode !== null) throw Error('启用浏览器模式后进程退出')

  const login = await fetch(url + 'api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${port}` },
    body: JSON.stringify({ user: '', password: '' }),
  })
  console.log('http api validation:', login.status, (await login.json()).error)
  const profile = await fetch(url + 'api/profile', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: `http://127.0.0.1:${port}`,
      Authorization: 'Bearer bad',
    },
    body: '{}',
  })
  console.log('http api unauthorized:', profile.status, (await profile.json()).error)
  const badOrigin = await fetch(url + 'api/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: '{}',
  })
  console.log('http api bad origin blocked:', badOrigin.status)
  const config = JSON.parse(await readFile(resolve(userData, 'config.json'), 'utf8'))
  console.log('persisted browserMode:', config.browserMode)
  client.close()
  child.kill()
  await sleep(800)
  try {
    const { execFileSync } = await import('node:child_process')
    execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  } catch {}
  console.log('server stopped after exit:', await waitGone(url))

  // 2. Boot directly in browser/tray mode using --autostart (no window).
  child = spawn(executable, [...args, '--autostart', `--remote-debugging-port=${debugPort + 1}`], {
    cwd: root,
    env,
    stdio: 'ignore',
  })
  const again = await waitFetch(url)
  console.log('autostart tray service:', again.ok)
  await sleep(600)
  const list = await fetch(`http://127.0.0.1:${debugPort + 1}/json/list`)
    .then((r) => r.json())
    .catch(() => [])
  const windows = list.filter((t) => t.type === 'page' && t.url.startsWith('app://'))
  console.log('autostart desktop windows:', windows.length)
  if (windows.length) throw Error('--autostart 不应创建桌面窗口')
  if (child.exitCode !== null) throw Error('托盘模式进程没有保持运行')
  console.log('tray mode process alive:', child.exitCode === null)
} catch (error) {
  console.error('BROWSER SMOKE FAILED:', error.message)
  exitCode = 1
} finally {
  if (child) {
    child.kill()
    await sleep(300)
    try {
      const { execFileSync } = await import('node:child_process')
      execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    } catch {}
  }
  await rm(userData, { recursive: true, force: true })
  process.exit(exitCode)
}
