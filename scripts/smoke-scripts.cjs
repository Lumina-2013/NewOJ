// Exercise the production preload, script manager and Vue preferences together.
// Never read the real profile or run a saved script. This directory is new even
// when a previous smoke test was interrupted.
const { app } = require('electron')
const { mkdirSync, mkdtempSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { createServer } = require('node:http')
const assert = require('node:assert/strict')
const { setTimeout: delay } = require('node:timers/promises')
const root = join(__dirname, '..'),
  qa = join(root, '.qa')
mkdirSync(qa, { recursive: true })
const profile = mkdtempSync(join(qa, 'scripts-test-'))
process.env.NEWOJ_USER_DATA = profile
app.setAppPath(root)
app.setPath('userData', profile)
assert.equal(app.getPath('userData'), profile)
writeFileSync(
  join(profile, 'config.json'),
  JSON.stringify({ autoUpdate: false, autoLogin: false, dark: false })
)
const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' })
  res.end('<title>Local test</title>')
})

async function run(win) {
  const wc = win.webContents
  const exec = (script) => wc.executeJavaScript(script)
  const wait = async (condition) => {
    for (let i = 0; i < 100; i++) {
      if (await exec(condition)) return
      await delay(100)
    }
    console.log(
      'Fixture status',
      await exec(
        'window.newojDesktop.listScripts().then(r=>r.scripts.map(s=>[s.enabled,s.status.state,s.status.log.slice(-110)]))'
      )
    )
    throw Error('Timed out waiting for ' + condition)
  }
  const capture = async (name) => {
    await delay(460)
    const box = await exec('document.querySelector("dialog").getBoundingClientRect().toJSON()')
    const viewport = await exec('[innerWidth,innerHeight]')
    assert.ok(
      box.width <= Math.min(viewport[0], 760) + 1 && box.height <= viewport[1],
      name + ' dialog outside window'
    )
    const scroll = await exec(
      'Array.from(document.querySelectorAll(".pref-body,.script-card,.script-settings,.script-save-row")).map(el=>el.scrollWidth-el.clientWidth)'
    )
    assert.ok(
      scroll.every((px) => px <= 1),
      name + ' horizontal overflow ' + scroll
    )
    if (process.env.SMOKE_SHOTS) {
      const region = Object.fromEntries(['x', 'y', 'width', 'height'].map((k) => [k, Math.round(box[k])]))
      await wc.capturePage(region, { stayHidden: true, stayAwake: true })
      await delay(180)
      const image = await wc.capturePage(region, { stayHidden: true, stayAwake: true })
      writeFileSync(join(profile, name + '.png'), image.toPNG())
    }
    return Math.round(box.height)
  }
  const click = async (selector) => {
    await exec('document.querySelector(' + JSON.stringify(selector) + ').click()')
    await delay(100)
  }
  const value = (selector, text) =>
    exec(
      '(()=>{const f=document.querySelector(' +
        JSON.stringify(selector) +
        '); f.value=' +
        JSON.stringify(text) +
        '; f.dispatchEvent(new Event("input",{bubbles:true}))})()'
    )
  const call = (name, ...args) => exec('window.newojDesktop.' + name + '(...' + JSON.stringify(args) + ')')
  await wait('!!document.querySelector(".headSettings")')
  await click('.headSettings')
  const height = await capture('prefs')
  await exec(
    'Array.from(document.querySelectorAll(".pref-nav button")).find(el=>el.textContent.includes("全局脚本")).click()'
  )
  await wait('!!document.querySelector(".script-empty-card")')
  assert.equal(await capture('scripts-empty'), height)
  await click('.script-add')
  assert.equal(await capture('scripts-edit'), height)
  const first = "console.log('日志已就绪'+'x'.repeat(1500));setInterval(()=>{},1000)"
  await value('[aria-label="脚本名称"]', '全局脚本'.repeat(15))
  await value('.script-editor', first)
  await click('.script-save')
  await wait('!!document.querySelector(".script-card")')
  let [entry] = (await call('listScripts')).scripts
  assert.ok(entry && !entry.enabled && entry.status.state === 'stopped')
  assert.equal((await call('getScript', entry.id)).script.code, first)
  await click('.script-card .switcher')
  await click('.script-actions button:nth-child(2)')
  await wait('document.querySelector(".script-log")?.textContent.includes("日志已就绪")')
  assert.equal(await capture('scripts-log'), height)
  await click('.script-actions button:first-child')
  await value('.script-editor', "console.log('已更新');setInterval(()=>{},1000)")
  await click('.script-save')
  await wait('!!document.querySelector(".script-card")')
  await click('.script-actions button:nth-child(2)')
  await wait('document.querySelector(".script-log")?.textContent.includes("已更新")')
  await click('.script-card .switcher')
  await wait('document.querySelector(".script-card.off") !== null')
  await click('.script-actions .danger')
  await click('.script-actions .danger')
  await wait('!!document.querySelector(".script-empty-card")')
  console.log(
    'Settings, list, editor and long logs fit at height',
    height,
    'px. Create, edit, restart, switch and delete passed.'
  )
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const local = 'http://127.0.0.1:' + server.address().port + '/'
  const cases = [
    ['node', 'console.log("NODE-OK");setInterval(()=>{},1000)', 'NODE-OK'],
    [
      'node',
      '// ==UserScript==\n// @match ' +
        local +
        '*\n// ==/UserScript==\nGM_setValue("test", "WEB-OK"); GM_registerMenuCommand("test",()=>GM_log("MENU-OK")); GM_log(GM_getValue("test","no"))',
      'WEB-OK',
    ],
  ]
  if (process.platform === 'win32')
    cases.push(
      ['powershell', "Write-Output 'PS-OK'; Start-Sleep -Seconds 20", 'PS-OK'],
      [
        'batch',
        '@echo off\r\necho BATCH-OK\r\npowershell.exe -NoProfile -NonInteractive -Command "Start-Sleep -Seconds 20"',
        'BATCH-OK',
      ]
    )
  if (process.env.SMOKE_PYTHON) cases.push(['python', 'import time\nprint("PY-OK")\ntime.sleep(20)', 'PY-OK'])
  for (const [kind, code, marker] of cases) {
    console.log('Testing', marker)
    const added = await call('saveScript', { name: 'Fixture', kind, code, enabled: true })
    assert.ok(added.ok)
    try {
      await wait(
        'window.newojDesktop.listScripts().then(r=>r.scripts[0]?.status.log.includes("' + marker + '"))'
      )
      assert.equal((await call('getScript', added.id)).script.status.state, 'running')
      if (marker === 'WEB-OK') {
        const view = require('electron')
          .BrowserWindow.getAllWindows()
          .find((b) => b.webContents.getURL() === local)
        assert.ok(view)
        assert.equal(await view.webContents.executeJavaScript('typeof window.__newojUserScript'), 'undefined')
        view.webContents.send('newoj:script-command', 1)
        await wait('window.newojDesktop.listScripts().then(r=>r.scripts[0]?.status.log.includes("MENU-OK"))')
      }
      console.log(marker)
    } finally {
      assert.ok((await call('toggleScript', added.id, false)).ok)
      await wait('window.newojDesktop.listScripts().then(r=>r.scripts[0]?.status.state==="stopped")')
      await call('deleteScript', added.id)
    }
  }
  assert.deepEqual((await call('listScripts')).scripts, [])
  if (process.env.SMOKE_SHOTS) console.log(profile)
}
app.once('browser-window-created', (_event, win) => {
  win.show = () => {}
  win.webContents.once('did-finish-load', async () => {
    try {
      await run(win)
      process.exitCode = 0
    } catch (e) {
      console.error(e)
      process.exitCode = 1
    } finally {
      server.close()
      if (process.exitCode) app.once('will-quit', () => app.exit(1))
      app.quit()
    }
  })
})
setTimeout(() => {
  console.error('Global script smoke test timeout')
  process.exitCode = 1
  app.quit()
}, 85000).unref()
require('../electron/main.bundle.cjs')
