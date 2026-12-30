import { spawn } from 'node:child_process'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const port = 9223
const userData = resolve(root, '.smoke-data')
const shots = resolve(root, '.smoke-shots')
if (!process.env.SMOKE_KEEP_DATA) await rm(userData, { recursive: true, force: true })
await rm(shots, { recursive: true, force: true })
await mkdir(shots, { recursive: true })

const packaged = !!process.env.SMOKE_PACKAGED
const explicit = process.env.SMOKE_EXE
const electron = explicit
  ? resolve(explicit)
  : packaged
    ? resolve(root, 'release/win-unpacked/NewOJ.exe')
    : resolve(root, 'node_modules/electron/dist/electron.exe')
const standalone = !!(packaged || explicit)
const child = spawn(electron, standalone ? [`--remote-debugging-port=${port}`] : ['.', `--remote-debugging-port=${port}`], {
  cwd: root,
  env: { ...process.env, NEWOJ_USER_DATA: userData, ELECTRON_ENABLE_LOGGING: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let logs = ''
child.stdout.on('data', (d) => (logs += d))
child.stderr.on('data', (d) => (logs += d))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function getTarget() {
  for (let i = 0; i < 100; i++) {
    try {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json())
      const page = list.find((t) => t.type === 'page' && t.url.startsWith('app://'))
      if (page) return page
    } catch {}
    await sleep(200)
  }
  throw Error('没有找到应用页面：\n' + logs)
}

let ws
async function connect() {
  const target = await getTarget()
  ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((res, rej) => {
    ws.onopen = res
    ws.onerror = rej
  })
  let id = 0
  const pending = new Map()
  const errors = []
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data)
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(Error(msg.error.message))
      else resolve(msg.result)
    } else if (msg.method === 'Runtime.exceptionThrown') {
      errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text)
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push(msg.params.args.map((a) => a.value || a.description).join(' '))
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
  const waitFor = async (expression, timeout = 15000) => {
    const start = Date.now()
    while (Date.now() - start < timeout) {
      if (await evaluate(expression)) return true
      await sleep(150)
    }
    throw Error('等待超时: ' + expression)
  }
  const shot = async (name) => {
    const data = await send('Page.captureScreenshot', { format: 'png' })
    await writeFile(resolve(shots, name), Buffer.from(data.data, 'base64'))
  }
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Page.bringToFront')
  return { send, evaluate, waitFor, shot, errors }
}

let exitCode = 0
try {
  const { evaluate, waitFor, shot, errors } = await connect()
  await waitFor(`!!document.querySelector('.app')`)
  console.log('url:', await evaluate('location.href'))
  console.log('title:', await evaluate('document.title'))
  console.log('desktop:', await evaluate('JSON.stringify(window.newojDesktop && {v:window.newojDesktop.version,dark:window.newojDesktop.systemDark})'))
  console.log('header drag style:', await evaluate(`getComputedStyle(document.querySelector('header')).getPropertyValue('-webkit-app-region')`))
  console.log('api unauthorized:', await evaluate(`window.newojDesktop.api('profile', {}, 'bad').then(r => r.status + ':' + r.data.error)`))
  console.log('api empty login:', await evaluate(`window.newojDesktop.api('login', {user:'',password:''}, '').then(r => r.status + ':' + r.data.error)`))
  console.log(
    'api reactive login:',
    await evaluate(
      `window.newojDesktop.api('login', JSON.stringify(new Proxy({user:'',password:''}, {})), '').then(r => r.status + ':' + r.data.error)`
    )
  )
  await sleep(600)
  await shot('01-home.png')

  await evaluate(
    `[...document.querySelectorAll('.home-nav button')].find((b) => b.innerText.includes('比赛作业'))?.click()`
  )
  await waitFor(`document.querySelector('.assignments-page .panorama img')?.naturalWidth > 0`)
  await sleep(500)
  console.log(
    'assignments hero:',
    await evaluate(
      `document.querySelector('.assignments-page .landscape h1')?.innerText`
    )
  )
  await shot('01b-assignments.png')

  await evaluate(`location.hash = '#/work/demo/0'`)
  await waitFor(`!!document.querySelector('.cm-content')`)
  await sleep(700)
  await shot('02-work.png')
  await evaluate(`document.querySelector('.copy-statement').click()`)
  await sleep(700)
  const copyState = JSON.parse(
    await evaluate(
      `JSON.stringify({ copied: !!document.querySelector('.copy-statement.copied'), toast: document.querySelector('.toast')?.innerText || '', dialog: document.querySelector('dialog[open] .dialog-title')?.innerText || '' })`
    )
  )
  console.log('copy statement:', JSON.stringify(copyState))
  if (!copyState.copied && !copyState.dialog) throw Error('复制题面没有响应')
  if (copyState.dialog) {
    await evaluate(`document.querySelector('.dialog-title button.icon:last-child').click()`)
    await sleep(250)
  }
  console.log('run label before:', await evaluate(`document.querySelector('footer .run').innerText`))

  const t0 = Date.now()
  await evaluate(`document.querySelector('footer .run').click()`)
  await waitFor(`(() => { const b = document.querySelector('.result b'); return b && !b.innerText.includes('正在') && !b.innerText.includes('加载') })()`, 120000)
  console.log('first run ms:', Date.now() - t0)
  console.log('first result:', await evaluate(`document.querySelector('.result')?.innerText.replace(/\\s+/g,' ').slice(0,300)`))
  await sleep(300)
  await shot('03-result.png')

  const t1 = Date.now()
  await evaluate(`document.querySelector('footer .run').click()`)
  await waitFor(`(() => { const b = document.querySelector('.result b'); return b && !b.innerText.includes('正在') && !b.innerText.includes('加载') && !!document.querySelector('.work:not(.working)') })()`, 60000)
  console.log('second run ms:', Date.now() - t1)
  console.log('second result:', await evaluate(`document.querySelector('.result')?.innerText.replace(/\\s+/g,' ').slice(0,300)`))

  await evaluate(`document.querySelector('.headSettings').click()`)
  await waitFor(`!!document.querySelector('dialog[open] .code-preview')`)
  await evaluate(`document.querySelector('.pref-nav button:nth-child(3)').click()`)
  await waitFor(`!!document.querySelector('.switcher[aria-label="浏览器模式"]')`)
  console.log('settings note:', await evaluate(`document.querySelector('.pref-line').innerText`))
  console.log(
    'browser mode option:',
    await evaluate(
      `document.querySelector('.switcher[aria-label="浏览器模式"]').getAttribute('aria-checked')`
    )
  )
  await sleep(300)
  await shot('04-settings.png')
  await evaluate(`document.querySelector('.dialog-title button.icon:last-child').click()`)
  await sleep(250)

  await evaluate(`[...document.querySelectorAll('header button')].find(b => b.title === '深色模式')?.click()`)
  await waitFor(`document.querySelector('.app').classList.contains('dark')`)
  await sleep(500)
  await shot('05-dark.png')

  await evaluate(`location.hash = '#/'`)
  await sleep(700)
  await shot('06-home-dark.png')

  const imported = await evaluate(`(() => {
    const input = document.querySelector('.file-picker')
    const dt = new DataTransfer()
    dt.items.add(new File(['#include <iostream>\\nint main(){ std::cout << 42; }\\n'], 'demo.cpp', { type: 'text/plain' }))
    input.files = dt.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  })()`)
  await waitFor(`!document.querySelector('.app').classList.contains('at-home') && !!document.querySelector('.cm-content')`)
  await waitFor(`document.querySelector('.cm-content')?.innerText.includes('42')`)
  console.log('import from home opened work view:', imported)
  console.log('import toast:', await evaluate(`document.querySelector('.toast')?.innerText || ''`))
  console.log('footer import button:', await evaluate(`!!document.querySelector('footer .import-code')`))
  await sleep(300)
  await shot('07-imported.png')

  console.log('console errors:', errors.length ? errors : 'none')
  if (errors.length) exitCode = 1
} catch (error) {
  console.error('SMOKE FAILED:', error.message)
  console.error(logs.slice(-3000))
  exitCode = 1
} finally {
  try {
    ws?.close()
  } catch {}
  child.kill()
  await sleep(500)
  try {
    const { execFileSync } = await import('node:child_process')
    execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  } catch {}
  process.exit(exitCode)
}
