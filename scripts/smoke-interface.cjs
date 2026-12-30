// Run after building dist. A hidden Electron window and a fresh profile keep
// real accounts, the updater and the user's mouse out of the test.
const { app, BrowserWindow } = require('electron')
const { join } = require('node:path')
const { mkdirSync, mkdtempSync } = require('node:fs')
const root = join(__dirname, '..')
const qa = join(root, '.qa')
mkdirSync(qa, { recursive: true })
app.setPath('userData', mkdtempSync(join(qa, 'interface-')))

async function exercise() {
  const find = (selector) => document.querySelector(selector)
  const assert = (v, msg) => {
    if (!v) throw Error(msg)
  }
  const wait = async (predicate) => {
    for (let i = 0; i < 120; i++) {
      if (predicate()) return
      await new Promise((r) => setTimeout(r, 40))
    }
    throw Error('Timed out: ' + predicate)
  }
  const click = async (selector) => {
    find(selector).click()
    await new Promise((r) => setTimeout(r, 30))
  }
  // No network traffic. Check what would reach the school bridge, including
  // the fail-closed path before a single login request is made.
  const calls = []
  window.fetch = async (target, opts) => {
    const action = target.split('/').pop()
    if (action === 'login') {
      const body = JSON.parse(opts.body)
      calls.push(Object.keys(body).sort().join(','))
      if (body.password === 'rejected') return Response.json({ error: '登录失败' }, { status: 400 })
      return Response.json({ user: 'fixture', token: 'mock', items: [], pages: 1 })
    }
    return Response.json({})
  }
  await click('.account')
  assert(document.activeElement.id === 'school-account', 'login focus')
  assert(!find('#developer-options input'), 'developer field must start collapsed')
  const login = find('#school-access')
  const password = find('#school-password')
  find('#school-account').value = 'fixture'
  password.value = 'rejected'
  await click('.reveal-password')
  assert(password.type === 'text', 'show password')
  window.dispatchEvent(new Event('blur'))
  await wait(() => password.type === 'password')
  await click('.options-toggle')
  const developer = find('#developer-options input')
  developer.value = 'invalid-fixture'
  assert(!developer.form && developer.type === 'password', 'separate optional password')
  login.requestSubmit()
  await wait(() => find('.login-error'))
  assert(find('.login-error').textContent.includes('开发者密码') && !calls.length, 'invalid Max login')
  assert(!developer.value, 'clear optional field')
  await click('.options-toggle')
  login.requestSubmit()
  await wait(() => find('.login-error')?.textContent.includes('登录失败'))
  assert(!password.value, 'wipe rejected school password')
  password.value = 'fixture-login'
  login.requestSubmit()
  await wait(() => !find('dialog[open]'))
  assert(!find('.max-mark') && find('.account').textContent.includes('fixture'), 'normal login')
  assert(calls.join('|') === 'password,user|password,user', 'unexpected login fields')
  assert(
    !/fixture-login|invalid-fixture|rejected/.test(JSON.stringify([localStorage, sessionStorage])),
    'stored password'
  )

  // Sample the actual two canvases at every stage of the train's journey.
  const { createRail } = await import(new URL('../src/coastRail.js', location.href))
  for (const night of [false, true]) {
    const image = find('.landscape.in-view .paint' + (night ? '.moonlit' : '') + ' img')
    const hills = new Image()
    hills.src = './' + (night ? 'moonsea' : 'coast') + '-hills.webp'
    await Promise.all([image.decode(), hills.decode()])
    const canvas = document.createElement('canvas')
    canvas.width = 540
    canvas.height = 132
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const draw = createRail(canvas, image, hills, night)
    const pixels = (q) => {
      draw(q)
      return new Uint32Array(ctx.getImageData(0, 0, 540, 132).data.buffer)
    }
    const empty = pixels(1)
    const changes = (q) => {
      let count = 0
      const frame = pixels(q)
      for (let i = 0; i < frame.length; i++) {
        if (frame[i] === empty[i]) continue
        const x = i % 540,
          y = Math.floor(i / 540) + 214
        if (y < 317) assert(x > 130 && x < 485, 'train above tree, house or cypress at ' + [x, y, q])
        if (y >= 326) throw Error('train below bridge')
        count++
      }
      return count
    }
    assert(!changes(-1) && !changes(0.95), 'train visible at wrap')
    const parked = changes(0)
    assert(parked > 6400 && changes(-0.65) > 1400 && changes(0.53) > 800, 'train missing')
    for (let i = -90; i <= 90; i++) changes(i / 90)
    assert(changes(0) === parked, 'return pose')
    // Compare two identical foliage positions, one with and one without
    // rolling stock. The moving leaves must never reveal the wrap point.
    for (const tilt of [-0.03, 0.06]) {
      draw(1, tilt, tilt)
      const still = new Uint32Array(ctx.getImageData(0, 0, 540, 132).data.buffer)
      draw(-1, tilt, tilt)
      const wrapped = new Uint32Array(ctx.getImageData(0, 0, 540, 132).data.buffer)
      assert(
        still.every((v, i) => v === wrapped[i]),
        'train visible under wind'
      )
      assert(
        still.some((v, i) => v !== empty[i]),
        'grove did not move'
      )
    }
  }
  return 'Login privacy, school form, and day/night rail occlusion passed'
}

app
  .whenReady()
  .then(async () => {
    const win = new BrowserWindow({
      show: false,
      width: 1280,
      height: 850,
      webPreferences: { backgroundThrottling: false, sandbox: true },
    })
    win.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_, done) =>
      done({ cancel: true })
    )
    win.webContents.on('console-message', (event) => {
      if (event.level === 'error') console.error(event.message)
    })
    await win.loadFile(join(root, 'dist', 'index.html'))
    console.log(await win.webContents.executeJavaScript('(' + exercise.toString() + ')()'))
    const exerciseBank = require('./interface-bank.cjs')
    console.log(await win.webContents.executeJavaScript('(' + exerciseBank.toString() + ')()'))
    app.exit(0)
  })
  .catch((err) => {
    console.error(err)
    app.exit(1)
  })
