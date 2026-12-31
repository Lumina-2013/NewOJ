import {
  app,
  BrowserWindow,
  clipboard,
  Menu,
  Notification,
  dialog,
  ipcMain,
  nativeImage,
  nativeTheme,
  powerMonitor,
  protocol,
  screen,
  safeStorage,
  session,
  shell,
  Tray,
} from 'electron'
import { randomBytes } from 'node:crypto'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve, sep } from 'node:path'
import { checkUpdate, verifyReady, routes, modes, customBase } from './update.mjs'
import { schoolNetwork } from './school-network.mjs'
import {
  SCRIPT_KINDS,
  SCRIPT_LIMIT,
  interpreterFor,
  nodeScriptExtension,
  prepareScript,
  scriptExtension,
  scriptKindFromName,
} from './scripts.mjs'
import { scriptWindow, executeScript, askText } from './script-window.mjs'
import { isUserscript, parseUserscript, userscriptUrls } from './userscripts.mjs'
import { School } from '../bridge/client.mjs'

const APP_ID = 'com.newoj.desktop'
const SCHEME = 'app'
const HOST = 'newoj'
const ACTIONS = new Set([
  'login',
  'logout',
  'profile',
  'contests',
  'bank',
  'bankTypes',
  'questions',
  'progress',
  'rankings',
  'problem',
  'history',
  'prepare',
  'submit',
  'result',
])
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.gz': 'application/gzip',
  '.map': 'application/json; charset=utf-8',
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      codeCache: true,
    },
  },
])

const BROWSER_PORTS = process.env.NEWOJ_BROWSER_PORT
  ? [Number(process.env.NEWOJ_BROWSER_PORT)].filter((port) => Number.isInteger(port) && port > 0)
  : [4317, 4318, 4319, 4320]

if (process.env.NEWOJ_USER_DATA) {
  try {
    app.setPath('userData', resolve(process.env.NEWOJ_USER_DATA))
  } catch {}
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  boot()
}

function boot() {
  app.setName('NewOJ')
  // Keep the installed app's AUMID to itself. Development runs (electron.exe)
  // must not register the same ID or Windows may use Electron's shortcut icon
  // for the installed app's taskbar button.
  if (app.isPackaged) app.setAppUserModelId(APP_ID)

  let mainWindow
  let tray
  let downloadedUpdate = ''
  let readyUpdate = null
  let runningCheck = null
  let failures = 0
  let installing = false
  let allowQuit = false
  let quitting = false
  let scriptStore = []
  let scriptsPath = ''
  let scriptStoreError = ''
  const scriptRuntimes = new Map()
  let userscriptValues = {}
  let userscriptValuesPath = ''
  let userscriptMenuSeq = 0
  const userscriptSenders = new Map()
  let updateState = { phase: 'idle', version: '', percent: 0 }
  let autoUpdateTimer = null
  let browserServer
  let browserUrl = ''
  let browserStarting = null
  let config = {}
  let configPath = ''
  let credentialsPath = ''
  let saveTimer
  const sessions = new Map()

  const rootDir = app.getAppPath()
  const distDir = resolve(rootDir, 'dist')
  const iconPng = join(rootDir, 'build', 'icon.png')
  const iconIco = join(rootDir, 'build', 'icon.ico')
  const preloadPath = join(rootDir, 'electron', 'preload.cjs')
  const userscriptPreloadPath = join(rootDir, 'electron', 'userscript-preload.cjs')

  // Read icons through Node so they also load when build/ lives inside app.asar.
  function iconFromFile(file) {
    try {
      const image = nativeImage.createFromBuffer(readFileSync(file))
      if (!image.isEmpty()) return image
    } catch {}
    try {
      return nativeImage.createFromPath(file)
    } catch {
      return nativeImage.createEmpty()
    }
  }
  const windowIcon = iconFromFile(iconPng)
  const trayIcon = (() => {
    try {
      const ico = nativeImage.createFromPath(iconIco)
      if (!ico.isEmpty()) return ico
    } catch {}
    return windowIcon
  })()

  function loadConfig() {
    configPath = join(app.getPath('userData'), 'config.json')
    credentialsPath = join(app.getPath('userData'), 'credentials.bin')
    try {
      const data = JSON.parse(readFileSync(configPath, 'utf8'))
      if (data && typeof data === 'object') config = data
    } catch {
      config = {}
    }
    loadScripts()
    loadUserscriptValues()
  }

  function saveConfigNow() {
    try {
      mkdirSync(app.getPath('userData'), { recursive: true })
      writeFileSync(configPath, JSON.stringify(config, null, 2))
    } catch {}
  }

  function saveConfig() {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(saveConfigNow, 150)
  }

  async function saveCredentials(user, password) {
    if (config.autoLogin === false) return
    try {
      if (!(await safeStorage.isAsyncEncryptionAvailable())) return
      const encrypted = await safeStorage.encryptStringAsync(JSON.stringify({ user, password }))
      writeFileSync(credentialsPath, encrypted)
    } catch {}
  }

  async function readCredentials() {
    try {
      if (!(await safeStorage.isAsyncEncryptionAvailable())) return null
      const { result } = await safeStorage.decryptStringAsync(readFileSync(credentialsPath))
      const data = JSON.parse(result)
      if (typeof data?.user === 'string' && data.user && typeof data.password === 'string' && data.password)
        return { user: data.user, password: data.password }
    } catch {}
    return null
  }

  function clearCredentials() {
    try {
      unlinkSync(credentialsPath)
    } catch {}
  }

  function isTrusted(event) {
    try {
      const sender = new URL(event.senderFrame?.url || '')
      return (
        event.sender === mainWindow?.webContents && sender.protocol === SCHEME + ':' && sender.host === HOST
      )
    } catch {
      return false
    }
  }

  function apiError(error) {
    if (error?.name === 'TimeoutError' || error?.message === 'fetch failed')
      return '连接学校超时或失败。请稍后重试。'
    return error?.message || '请求失败，请重试。'
  }

  function openExternal(url) {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {})
  }

  function sendToWindow(channel, value) {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, value)
  }

  function applyAutoStart(enabled) {
    // Diagnostic launches with isolated app data must not change the installed app's login item.
    if (!app.isPackaged || process.env.NEWOJ_USER_DATA) return
    try {
      app.setLoginItemSettings({
        openAtLogin: !!enabled,
        path: process.execPath,
        args: enabled ? ['--autostart'] : [],
      })
    } catch {}
  }

  function openBrowser() {
    if (process.env.NEWOJ_NO_BROWSER) return
    if (browserUrl) shell.openExternal(browserUrl).catch(() => {})
  }

  function showMainWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createWindow()
      return
    }
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  }

  function showTrayNotice() {
    if (config.trayNoticeShown) return
    config.trayNoticeShown = true
    saveConfig()
    if (!Notification.isSupported()) return
    const notification = new Notification({
      title: 'NewOJ 仍在后台运行',
      body: '窗口已最小化到系统托盘。点击托盘图标重新打开，右键托盘图标可退出。',
      icon: windowIcon,
      silent: true,
    })
    notification.on('click', () => showMainWindow())
    notification.show()
  }

  function updateTrayMenu() {
    if (!tray) return
    const browser = !!config.browserMode
    const items = [
      {
        label: browser && browserUrl ? 'NewOJ · ' + browserUrl : 'NewOJ 桌面窗口模式',
        enabled: false,
      },
      { type: 'separator' },
      {
        label: '在浏览器中打开',
        enabled: browser && !!browserUrl,
        click: () => openBrowser(),
      },
      { type: 'separator' },
      { label: '桌面窗口模式', type: 'radio', checked: !browser, click: () => switchMode(false) },
      { label: '浏览器模式', type: 'radio', checked: browser, click: () => switchMode(true) },
      { type: 'separator' },
      { label: browser ? '开机自启动：已开启' : '开机自启动：关闭', enabled: false },
      { label: '打开数据目录', click: () => shell.openPath(app.getPath('userData')) },
      { label: '检查更新', click: () => checkForUpdates(true) },
    ]
    if (downloadedUpdate) {
      items.push({
        label: '重启并安装更新 ' + downloadedUpdate,
        click: () => quitAndInstallUpdate(),
      })
    }
    items.push(
      { type: 'separator' },
      {
        label: '退出 NewOJ',
        click: () => {
          quitting = true
          app.quit()
        },
      }
    )
    tray.setContextMenu(Menu.buildFromTemplate(items))
  }

  function createTray() {
    if (tray) return
    if (trayIcon.isEmpty()) return
    tray = new Tray(trayIcon)
    tray.setToolTip('NewOJ')
    tray.on('click', () => {
      if (config.browserMode) openBrowser()
      else showMainWindow()
    })
    tray.on('double-click', () => {
      if (config.browserMode) openBrowser()
      else showMainWindow()
    })
    updateTrayMenu()
  }

  function dropSession(key) {
    const entry = sessions.get(key)
    sessions.delete(key)
    if (entry) void entry.s.close()
  }
  async function handleAction(action, params = {}, token) {
    if (typeof action !== 'string' || !ACTIONS.has(action)) {
      return { ok: false, status: 400, data: { error: '请求参数不正确。' } }
    }
    try {
      if (action === 'login') {
        if (typeof params?.user !== 'string' || typeof params?.password !== 'string')
          throw Error('请填写学号和密码。')
        if (params.user.length > 100 || params.password.length > 200) throw Error('输入内容过长。')
        const school = new School(schoolNetwork())
        let info
        try {
          info = await school.login({ user: params.user, password: params.password })
        } catch (error) {
          await school.close()
          throw error
        }
        const key = randomBytes(32).toString('hex')
        sessions.set(key, { s: school, seen: Date.now() })
        await saveCredentials(params.user, params.password)
        return { ok: true, status: 200, data: { ...info, token: key } }
      }
      const entry = typeof token === 'string' ? sessions.get(token) : null
      if (!entry) return { ok: false, status: 401, data: { error: '请重新登录 LBOJ。' } }
      entry.seen = Date.now()
      if (action === 'logout') {
        dropSession(token)
        clearCredentials()
        return { ok: true, status: 200, data: {} }
      }
      if (action === 'submit' && typeof params?.source === 'string' && params.source.length > 300000)
        throw Error('代码过长。')
      const data = await entry.s.execute(action, params)
      return { ok: true, status: 200, data }
    } catch (error) {
      if (error?.status === 401 && token) dropSession(token)
      return { ok: false, status: error?.status || 400, data: { error: apiError(error) } }
    }
  }

  function createBrowserHttpServer(port) {
    return http.createServer(async (req, res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('X-Frame-Options', 'DENY')
      const expectedHost = '127.0.0.1:' + port
      if (req.headers.host !== expectedHost) {
        res.writeHead(403).end()
        return
      }
      const rawUrl = req.url || '/'
      if (!rawUrl.startsWith('/api/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.writeHead(404).end()
          return
        }
        try {
          const url = new URL(rawUrl, 'http://' + expectedHost)
          let pathname = decodeURIComponent(url.pathname)
          if (!pathname || pathname === '/') pathname = '/index.html'
          const filePath = resolve(distDir, '.' + pathname)
          if (filePath !== distDir && !filePath.startsWith(distDir + sep)) {
            res.writeHead(404).end()
            return
          }
          const data = await readFile(filePath)
          const ext = extname(filePath).toLowerCase()
          let cache = 'no-cache'
          if (pathname === '/index.html') cache = 'no-store'
          else if (pathname.startsWith('/assets/')) cache = 'public, max-age=31536000, immutable'
          else if (pathname.startsWith('/clang/bin/') && url.searchParams.has('v'))
            cache = 'public, max-age=31536000, immutable'
          res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream')
          res.setHeader('Cache-Control', cache)
          res.end(req.method === 'HEAD' ? undefined : data)
        } catch {
          res.writeHead(404).end()
        }
        return
      }
      const localOrigin = 'http://127.0.0.1:' + port
      const origin = req.headers.origin
      if (origin !== localOrigin) {
        res.writeHead(403).end()
        return
      }
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Access-Control-Allow-Methods', 'POST')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      if (req.method === 'OPTIONS') {
        res.writeHead(204).end()
        return
      }
      if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') {
        res.writeHead(403).end()
        return
      }
      try {
        let body = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          body += chunk
          if (body.length > 300000) throw Error('代码过长。')
        }
        const params = JSON.parse(body || '{}')
        const action = rawUrl.slice(5).split('?')[0]
        const token = req.headers.authorization?.slice(7)
        const result = await handleAction(action, params, token)
        res.statusCode = result.status
        res.end(JSON.stringify(result.data ?? {}))
      } catch (error) {
        res.statusCode = 400
        res.end(JSON.stringify({ error: apiError(error) }))
      }
    })
  }

  function listenOn(server, port) {
    return new Promise((resolve, reject) => {
      const onError = (error) => {
        server.removeListener('listening', onListening)
        reject(error)
      }
      const onListening = () => {
        server.removeListener('error', onError)
        resolve()
      }
      server.once('error', onError)
      server.once('listening', onListening)
      server.listen(port, '127.0.0.1')
    })
  }

  async function isNewOJServer(port) {
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/', {
        signal: AbortSignal.timeout(1200),
      })
      if (!response.ok) return false
      const html = await response.text()
      return html.includes('NewOJ')
    } catch {
      return false
    }
  }

  async function startBrowserServer() {
    if (browserServer || browserUrl) return browserUrl
    if (browserStarting) return browserStarting
    browserStarting = (async () => {
      for (const port of BROWSER_PORTS) {
        const server = createBrowserHttpServer(port)
        try {
          await listenOn(server, port)
          browserServer = server
          browserUrl = 'http://127.0.0.1:' + port + '/'
          updateTrayMenu()
          return browserUrl
        } catch (error) {
          try {
            server.close()
          } catch {}
          if (error?.code === 'EADDRINUSE' && (await isNewOJServer(port))) {
            browserUrl = 'http://127.0.0.1:' + port + '/'
            updateTrayMenu()
            return browserUrl
          }
        }
      }
      updateTrayMenu()
      return ''
    })().finally(() => {
      browserStarting = null
    })
    return browserStarting
  }

  function stopBrowserServer() {
    if (browserServer) {
      try {
        browserServer.close()
      } catch {}
      browserServer = null
    }
    browserUrl = ''
    updateTrayMenu()
  }

  async function switchMode(enabled) {
    const browser = !!enabled
    if (browser === !!config.browserMode) {
      createTray()
      if (browser) {
        await startBrowserServer()
        updateTrayMenu()
      }
      return true
    }
    config.browserMode = browser
    saveConfig()
    applyAutoStart(browser)
    createTray()
    if (browser) {
      updateTrayMenu()
      const url = await startBrowserServer()
      if (!url) {
        config.browserMode = false
        saveConfig()
        applyAutoStart(false)
        updateTrayMenu()
        return false
      }
      openBrowser()
      const target = mainWindow
      if (target && !target.isDestroyed()) {
        saveWindowBounds()
        saveConfigNow()
        setTimeout(() => {
          if (config.browserMode && target && !target.isDestroyed()) target.destroy()
        }, 250)
      }
      return true
    }
    stopBrowserServer()
    updateTrayMenu()
    showMainWindow()
    return true
  }

  function overlayColors(dark) {
    return {
      color: '#00000000',
      symbolColor: dark ? '#e8f5ff' : '#1b384e',
      height: 58,
    }
  }

  function applyTheme(dark) {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.setBackgroundColor(dark ? '#091623' : '#edf5fb')
    if (process.platform !== 'darwin' && typeof mainWindow.setTitleBarOverlay === 'function') {
      try {
        mainWindow.setTitleBarOverlay(overlayColors(dark))
      } catch {}
    }
  }

  function setZoom(value) {
    const zoom = Math.min(1.6, Math.max(0.6, Math.round(value * 10) / 10))
    config.zoom = zoom
    saveConfig()
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.webContents.setZoomFactor(zoom)
    sendToWindow('newoj:toast', zoom === 1 ? '界面缩放已重置' : `界面缩放 ${Math.round(zoom * 100)}%`)
  }

  function setUpdateState(next) {
    updateState = { ...updateState, ...next }
    sendToWindow('newoj:update-state', updateState)
  }

  function showUpdateNotification(title, body) {
    if (!Notification.isSupported()) return
    const notification = new Notification({
      title,
      body,
      icon: windowIcon,
    })
    notification.on('click', () => {
      if (config.browserMode) openBrowser()
      else showMainWindow()
    })
    notification.show()
  }

  function setupUpdater() {
    let customUrl = ''
    try {
      customUrl = customBase(config.updateUrl)
    } catch {}
    const mode =
      modes.includes(config.updateMode) && (config.updateMode !== 'custom' || customUrl)
        ? config.updateMode
        : 'auto'
    updateState = { ...updateState, mode, customUrl, checked: config.lastUpdateCheck || 0 }
    powerMonitor.on('resume', () => scheduleAutoUpdateCheck(8000))
    ipcMain.on('newoj:online', (event) => {
      if (isTrusted(event)) scheduleAutoUpdateCheck(3000)
    })
  }

  function scheduleAutoUpdateCheck(delay = 4500) {
    clearTimeout(autoUpdateTimer)
    if (!app.isPackaged || config.autoUpdate === false || readyUpdate || installing) return
    autoUpdateTimer = setTimeout(() => void checkForUpdates(), delay)
  }

  function reportUpdate(next) {
    if (next.phase === 'downloading') mainWindow?.setProgressBar(next.percent / 100)
    else mainWindow?.setProgressBar(-1)
    setUpdateState(next)
  }
  function updateFeedback(text) {
    if (process.env.NEWOJ_UPDATE_NO_PROMPT) return
    if (mainWindow?.isVisible()) sendToWindow('newoj:toast', text)
    else showUpdateNotification('NewOJ 更新', text)
  }

  async function checkForUpdates(manual = false, folder = '') {
    if (installing || runningCheck || (!manual && config.autoUpdate === false)) return
    if (readyUpdate) {
      if (manual) {
        setUpdateState({ phase: 'downloaded' })
        updateFeedback('新版本已下载，可在设置或托盘菜单安装')
      }
      return
    }
    if (!app.isPackaged) {
      reportUpdate({ phase: 'error', message: '请在安装后的桌面版检查更新' })
      return
    }
    clearTimeout(autoUpdateTimer)
    const active = new AbortController()
    runningCheck = active
    let wait = 4 * 60 * 60 * 1000
    try {
      const connection = session.fromPartition('newoj-updates')
      const override = process.env.NEWOJ_UPDATE_URL
      const dirs = process.env.NEWOJ_UPDATE_LOCAL_DIR
      const result = await checkUpdate({
        current: app.getVersion(),
        cache: join(app.getPath('userData'), 'updates'),
        sources: folder
          ? []
          : override
            ? routes('custom', override)
            : routes(updateState.mode, updateState.customUrl),
        localDirs: folder
          ? [folder]
          : dirs
            ? [resolve(dirs)]
            : [app.getPath('desktop'), app.getPath('downloads')],
        onlyLocal: !!folder,
        fetcher: (url, opts) => connection.fetch(url, opts),
        signal: active.signal,
        report: reportUpdate,
      })
      active.signal.throwIfAborted()
      failures = 0
      config.lastUpdateCheck = Date.now()
      saveConfig()
      if (result) {
        readyUpdate = result
        downloadedUpdate = result.version
        updateTrayMenu()
        reportUpdate({
          phase: 'downloaded',
          version: result.version,
          percent: 100,
          source: result.source,
          checked: Date.now(),
          message: '签名与安装包已校验',
        })
        if (!mainWindow?.isVisible())
          updateFeedback('新版本 ' + result.version + ' 已就绪，可从托盘菜单安装。')
      } else if (manual) updateFeedback('已是最新版本 v' + app.getVersion())
    } catch (e) {
      if (active.signal.aborted) return
      wait = [1, 5, 15, 60][Math.min(failures++, 3)] * 60000
      const message = e.code ? '无法访问更新目录，请检查磁盘空间和权限。' : e.message
      reportUpdate({ phase: 'error', message, percent: 0, checked: Date.now() })
      if (manual) updateFeedback(message)
    } finally {
      runningCheck = null
      if (!active.signal.aborted) scheduleAutoUpdateCheck(wait)
    }
  }

  async function quitAndInstallUpdate(restart = true) {
    if (!readyUpdate || installing || process.env.NEWOJ_USER_DATA) return { ok: false }
    installing = true
    try {
      if (!(await verifyReady(readyUpdate, app.getVersion()))) throw Error('安装包已变更')
      saveConfigNow()
      const child = spawn(readyUpdate.file, ['--updated', '/S', ...(restart ? ['--force-run'] : [])], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      })
      await new Promise((resolve, reject) => {
        child.once('error', reject)
        child.once('spawn', resolve)
      })
      child.unref()
      allowQuit = true
      setTimeout(() => app.quit(), 120)
      return { ok: true }
    } catch {
      installing = false
      readyUpdate = null
      downloadedUpdate = ''
      updateTrayMenu()
      reportUpdate({ phase: 'error', message: '验证或启动安装包失败，请重新检查更新。', percent: 0 })
      if (!restart) {
        allowQuit = true
        app.quit()
      } else scheduleAutoUpdateCheck(60000)
      return { ok: false }
    }
  }

  function visibleBounds() {
    const width = Math.min(2600, Math.max(960, Number(config.width) || 1360))
    const height = Math.min(1800, Math.max(620, Number(config.height) || 860))
    const bounds = { width, height }
    if (Number.isFinite(config.x) && Number.isFinite(config.y)) {
      const fits = screen.getAllDisplays().some((display) => {
        const a = display.workArea
        return (
          config.x < a.x + a.width - 120 &&
          config.x + width > a.x + 120 &&
          config.y >= a.y - 40 &&
          config.y < a.y + a.height - 120
        )
      })
      if (fits) {
        bounds.x = Math.round(config.x)
        bounds.y = Math.round(config.y)
      }
    }
    return bounds
  }

  function saveWindowBounds() {
    if (!mainWindow || mainWindow.isDestroyed()) return
    config.maximized = mainWindow.isMaximized()
    if (!config.maximized && !mainWindow.isMinimized() && !mainWindow.isFullScreen()) {
      const bounds = mainWindow.getBounds()
      config.x = bounds.x
      config.y = bounds.y
      config.width = bounds.width
      config.height = bounds.height
    }
    saveConfig()
  }

  function createWindow() {
    const dark = typeof config.dark === 'boolean' ? config.dark : nativeTheme.shouldUseDarkColors
    const bounds = visibleBounds()
    mainWindow = new BrowserWindow({
      ...bounds,
      minWidth: 960,
      minHeight: 620,
      show: false,
      title: 'NewOJ',
      backgroundColor: dark ? '#091623' : '#edf5fb',
      icon: windowIcon,
      autoHideMenuBar: true,
      titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
      titleBarOverlay: process.platform === 'darwin' ? false : overlayColors(dark),
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: false,
        additionalArguments: [
          '--newoj-platform=' + process.platform,
          '--newoj-version=' + app.getVersion(),
          '--newoj-dark=' + (dark ? '1' : '0'),
          '--newoj-browser-mode=' + (config.browserMode ? '1' : '0'),
          '--newoj-auto-update=' + (config.autoUpdate === false ? '0' : '1'),
          '--newoj-auto-login=' + (config.autoLogin === false ? '0' : '1'),
        ],
      },
    })

    mainWindow.setMenuBarVisibility(false)
    if (!windowIcon.isEmpty()) mainWindow.setIcon(windowIcon)

    let boundsTimer
    const queueBounds = () => {
      clearTimeout(boundsTimer)
      boundsTimer = setTimeout(saveWindowBounds, 200)
    }
    mainWindow.on('resize', queueBounds)
    mainWindow.on('move', queueBounds)
    mainWindow.on('maximize', queueBounds)
    mainWindow.on('unmaximize', queueBounds)
    mainWindow.on('focus', () => mainWindow?.flashFrame(false))

    mainWindow.once('ready-to-show', () => {
      if (config.maximized) mainWindow.maximize()
      mainWindow.show()
    })

    mainWindow.webContents.on('did-finish-load', () => {
      const zoom = Number(config.zoom)
      mainWindow.webContents.setZoomFactor(Number.isFinite(zoom) ? Math.min(1.6, Math.max(0.6, zoom)) : 1)
    })

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      openExternal(url)
      return { action: 'deny' }
    })

    mainWindow.webContents.on('will-navigate', (event, url) => {
      if (url.startsWith(SCHEME + '://' + HOST + '/')) return
      event.preventDefault()
      openExternal(url)
    })

    mainWindow.webContents.on('context-menu', (event, params) => {
      const items = []
      if (params.linkURL) {
        items.push({
          label: '在浏览器中打开链接',
          click: () => openExternal(params.linkURL),
        })
        items.push({ type: 'separator' })
      }
      if (params.isEditable) {
        items.push(
          { label: '剪切', role: 'cut', enabled: params.editFlags.canCut },
          { label: '复制', role: 'copy', enabled: params.editFlags.canCopy },
          { label: '粘贴', role: 'paste', enabled: params.editFlags.canPaste },
          { type: 'separator' },
          { label: '全选', role: 'selectAll' }
        )
      } else if (params.selectionText) {
        items.push({ label: '复制', role: 'copy' })
      }
      if (!items.length) return
      Menu.buildFromTemplate(items).popup({ window: mainWindow })
    })

    mainWindow.on('close', (event) => {
      clearTimeout(boundsTimer)
      saveWindowBounds()
      saveConfigNow()
      if (quitting || allowQuit || config.browserMode) return
      event.preventDefault()
      mainWindow.hide()
      createTray()
      showTrayNotice()
    })
    mainWindow.on('closed', () => {
      mainWindow = null
    })

    mainWindow.loadURL(SCHEME + '://' + HOST + '/')
  }

  function buildMenu() {
    const template = [
      {
        label: '文件',
        submenu: [
          {
            label: '导入代码…',
            accelerator: 'CmdOrCtrl+O',
            click: () => sendToWindow('newoj:menu', 'import'),
          },
          {
            label: '导出代码…',
            accelerator: 'CmdOrCtrl+Shift+S',
            click: () => sendToWindow('newoj:menu', 'export'),
          },
          {
            label: '全局脚本…',
            click: () => sendToWindow('newoj:menu', 'scripts'),
          },
          { type: 'separator' },
          {
            label: '打开数据目录',
            click: () => shell.openPath(app.getPath('userData')),
          },
          { type: 'separator' },
          { label: '退出', role: 'quit' },
        ],
      },
      {
        label: '视图',
        submenu: [
          {
            label: '放大界面',
            accelerator: 'CmdOrCtrl+Plus',
            click: () => setZoom((Number(config.zoom) || 1) + 0.1),
          },
          {
            label: '缩小界面',
            accelerator: 'CmdOrCtrl+-',
            click: () => setZoom((Number(config.zoom) || 1) - 0.1),
          },
          {
            label: '实际大小',
            accelerator: 'CmdOrCtrl+0',
            click: () => setZoom(1),
          },
          { type: 'separator' },
          {
            label: '重新加载界面',
            accelerator: 'CmdOrCtrl+R',
            click: () => mainWindow?.webContents.reload(),
          },
          {
            label: '全屏',
            accelerator: 'F11',
            click: () => mainWindow?.setFullScreen(!mainWindow.isFullScreen()),
          },
          { type: 'separator' },
          {
            label: '开发者工具',
            accelerator: 'CmdOrCtrl+Shift+I',
            click: () => mainWindow?.webContents.toggleDevTools(),
          },
        ],
      },
      {
        label: '帮助',
        submenu: [
          {
            label: '访问 NewOJ 网页版',
            click: () => openExternal('https://lumina-2013.github.io/NewOJ/'),
          },
          {
            label: '查看使用说明',
            click: () => openExternal('https://github.com/Lumina-2013/NewOJ#readme'),
          },
          { type: 'separator' },
          { label: '检查更新…', click: () => checkForUpdates(true) },
          { label: '关于 NewOJ', click: showAbout },
        ],
      },
    ]
    Menu.setApplicationMenu(Menu.buildFromTemplate(template))
  }

  function showAbout() {
    const options = {
      type: 'info',
      title: '关于 NewOJ',
      message: 'NewOJ 桌面版',
      detail: [
        `版本 ${app.getVersion()} · 作者 周图南`,
        '面向 LBOJ 比赛作业的本地算法工作台',
        '',
        `Electron ${process.versions.electron} · Chromium ${process.versions.chrome} · Node.js ${process.versions.node}`,
        '',
        '本地编译由 Clang WebAssembly 提供，无需安装编译器。',
        '题库、草稿和设置保存在此电脑。',
      ].join('\n'),
      buttons: ['好的'],
      noLink: true,
    }
    try {
      options.icon = windowIcon
    } catch {}
    if (mainWindow) dialog.showMessageBox(mainWindow, options)
    else dialog.showMessageBox(options)
  }

  function registerProtocol() {
    protocol.handle(SCHEME, async (request) => {
      try {
        const url = new URL(request.url)
        if (url.host !== HOST) return new Response('Not Found', { status: 404 })
        let pathname = decodeURIComponent(url.pathname)
        if (!pathname || pathname === '/') pathname = '/index.html'
        const filePath = resolve(distDir, '.' + pathname)
        if (filePath !== distDir && !filePath.startsWith(distDir + sep))
          return new Response('Forbidden', { status: 403 })
        const data = await readFile(filePath)
        const ext = extname(filePath).toLowerCase()
        let cache = 'no-cache'
        if (pathname === '/index.html') cache = 'no-store'
        else if (pathname.startsWith('/assets/')) cache = 'public, max-age=31536000, immutable'
        else if (pathname.startsWith('/clang/bin/') && url.searchParams.has('v'))
          cache = 'public, max-age=31536000, immutable'
        return new Response(data, {
          headers: {
            'Content-Type': MIME[ext] || 'application/octet-stream',
            'Cache-Control': cache,
            'X-Content-Type-Options': 'nosniff',
          },
        })
      } catch {
        return new Response('Not Found', { status: 404 })
      }
    })
  }

  function normalizeScript(raw) {
    if (!raw || typeof raw !== 'object') return null
    const id = typeof raw.id === 'string' && /^[a-f0-9]{12}$/.test(raw.id) ? raw.id : ''
    const kind = SCRIPT_KINDS.includes(raw.kind) ? raw.kind : ''
    const code = typeof raw.code === 'string' ? raw.code.slice(0, SCRIPT_LIMIT) : ''
    if (!id || !kind || !code) return null
    return {
      id,
      name: (typeof raw.name === 'string' ? raw.name.trim().slice(0, 60) : '') || '未命名脚本',
      kind,
      code,
      enabled: raw.enabled !== false,
      created: Number(raw.created) || Date.now(),
    }
  }

  function loadScripts() {
    scriptsPath = join(app.getPath('userData'), 'scripts.json')
    try {
      const data = JSON.parse(readFileSync(scriptsPath, 'utf8'))
      const list = data?.scripts
      if (!Array.isArray(list) || list.length > 30) throw Error('Invalid script list')
      const normalized = list.map(normalizeScript)
      if (
        normalized.some((entry, i) => !entry || entry.code !== list[i].code) ||
        new Set(normalized.map((entry) => entry.id)).size !== normalized.length
      )
        throw Error('Invalid script entry')
      scriptStore = normalized
    } catch (e) {
      scriptStore = []
      if (e.code !== 'ENOENT')
        scriptStoreError = '无法读取全局脚本，已暂停运行并保留原文件。请检查 scripts.json 后重启。'
    }
  }

  // Commit to disk before changing a running script. A failed save must leave
  // the previous file, process and the switch shown in Preferences in sync.
  function commitScripts(next) {
    if (scriptStoreError) return { ok: false, error: scriptStoreError }
    const temp = scriptsPath + '.' + randomBytes(6).toString('hex') + '.tmp'
    try {
      mkdirSync(app.getPath('userData'), { recursive: true })
      writeFileSync(temp, JSON.stringify({ version: 1, scripts: next }, null, 2), { flag: 'wx', flush: true })
      renameSync(temp, scriptsPath)
      scriptStore = next
      return null
    } catch {
      try {
        unlinkSync(temp)
      } catch {}
      return { ok: false, error: '脚本保存失败，请检查磁盘空间和目录权限。原脚本未更改。' }
    }
  }

  function scriptFile(id, kind, code = '') {
    const dir = join(app.getPath('userData'), 'script-files')
    mkdirSync(dir, { recursive: true })
    const ext = kind === 'node' ? nodeScriptExtension(code) : scriptExtension(kind)
    return join(dir, id + '.' + ext)
  }

  function killTree(child) {
    if (!child) return
    if (process.platform === 'win32' && child.pid) {
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      })
      const fallback = () => {
        if (child.exitCode !== null || child.signalCode || child.killed) return
        try {
          child.kill()
        } catch {}
      }
      // Taskkill can stall on busy systems. The fallback uses the original
      // process handle only, and is cancelled as soon as that child exits.
      const timer = setTimeout(fallback, 2200)
      timer.unref?.()
      child.once('exit', () => clearTimeout(timer))
      killer.once('error', fallback)
      killer.once('exit', (code) => {
        if (code !== 0) fallback()
      })
      return
    }
    try {
      child.kill('SIGKILL')
    } catch {}
  }

  function appendScriptLog(rt, text) {
    const clean = String(text ?? '').replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')
    if (!clean) return
    rt.log = (rt.log + clean).slice(-24000)
  }

  function logLine(rt, text) {
    const d = new Date()
    const time = [d.getHours(), d.getMinutes(), d.getSeconds()]
      .map((n) => String(n).padStart(2, '0'))
      .join(':')
    appendScriptLog(rt, '[' + time + '] ' + text + '\n')
  }

  function scriptStatus(id) {
    const rt = scriptRuntimes.get(id)
    if (!rt)
      return { state: 'stopped', pid: null, started: 0, restarts: 0, error: '', log: '', browser: false }
    return {
      state: rt.state || 'stopped',
      pid: rt.pid || null,
      started: rt.started || 0,
      restarts: rt.restarts || 0,
      error: rt.error || '',
      log: rt.log || '',
      browser: !!rt.browser,
    }
  }

  function scriptErrorHint(kind, command, error) {
    if (error?.code === 'ENOENT')
      return kind === 'python'
        ? '未找到 Python 解释器，请先安装 Python 3 并加入 PATH。'
        : '未找到 ' + command + '，无法运行脚本。'
    return error?.message || '无法启动脚本。'
  }

  function loadUserscriptValues() {
    userscriptValuesPath = join(app.getPath('userData'), 'userscript-values.json')
    try {
      const data = JSON.parse(readFileSync(userscriptValuesPath, 'utf8'))
      if (data && typeof data === 'object' && !Array.isArray(data)) userscriptValues = data
    } catch {
      userscriptValues = {}
    }
  }

  function saveUserscriptValues() {
    try {
      mkdirSync(app.getPath('userData'), { recursive: true })
      writeFileSync(userscriptValuesPath, JSON.stringify(userscriptValues, null, 2))
    } catch {}
  }

  function buildUserscriptShim(script) {
    return (
      '(function(){' +
      'var bridge=window.__newojUserScript;if(!bridge)return;' +
      'window.unsafeWindow=window;' +
      'window.GM_info=' +
      JSON.stringify({ scriptHandler: 'NewOJ', version: app.getVersion(), script: { name: script.name } }) +
      ';' +
      'window.GM_getValue=function(k,d){return bridge.gmGetValue(String(k),d);};' +
      'window.GM_setValue=function(k,v){bridge.gmSetValue(String(k),v);};' +
      'window.GM_deleteValue=function(k){bridge.gmDeleteValue(String(k));};' +
      'window.GM_listValues=function(){return bridge.gmListValues()||[];};' +
      'window.GM_registerMenuCommand=bridge.gmRegisterMenu;window.onurlchange=null;window.prompt=bridge.prompt;' +
      'window.GM_unregisterMenuCommand=bridge.gmUnregisterMenu;' +
      'window.GM_openInTab=function(u){bridge.gmOpenInTab(String(u));return{closed:false,close:function(){}};};' +
      'window.GM_notification=function(o){bridge.gmNotification(typeof o==="string"?{text:o}:(o||{}));};' +
      'window.GM_setClipboard=function(t){bridge.gmSetClipboard(String(t));};' +
      'window.GM_addStyle=function(c){var s=document.createElement("style");s.textContent=String(c);(document.head||document.documentElement).appendChild(s);return s;};' +
      'window.GM_log=function(){bridge.gmLog(Array.prototype.slice.call(arguments).map(String).join(" "));};' +
      'if(typeof window.GM_xmlhttpRequest!=="function"){window.GM_xmlhttpRequest=function(d){try{fetch(d.url,{method:d.method||"GET",headers:d.headers||{},body:d.data}).then(function(r){return r.text().then(function(t){if(d.onload)d.onload({status:r.status,responseText:t,response:t,finalUrl:r.url});});}).catch(function(e){if(d.onerror)d.onerror(e);});}catch(e){if(d.onerror)d.onerror(e);}return{abort:function(){}};};}' +
      '})();'
    )
  }

  function closeRuntimeWindows(rt) {
    const wins = rt?.windows || []
    if (rt) rt.windows = []
    for (const win of wins) {
      try {
        if (!win.isDestroyed()) win.destroy()
      } catch {}
    }
  }

  function startUserscriptScript(script, rt) {
    const meta = parseUserscript(script.code)
    const urls = userscriptUrls(meta)
    rt.browser = true
    rt.windows = []
    rt.pid = null
    if (!urls.length) {
      rt.state = 'error'
      rt.error = '脚本没有可打开的 @match / @include 页面地址。'
      logLine(rt, rt.error)
      rt.stopRequested = true
      return
    }
    logLine(rt, '在后台页面运行用户脚本：' + urls.join(' , '))
    rt.state = 'starting'
    rt.started = Date.now()
    const total = urls.length
    let ok = 0
    let failed = 0
    const allFailed = () => {
      if (ok > 0 || failed < total) return
      if (rt.stopRequested || scriptRuntimes.get(script.id) !== rt) return
      closeRuntimeWindows(rt)
      rt.state = 'error'
      rt.error = '无法打开匹配的页面：' + urls.join(' , ')
      logLine(rt, rt.error + '，稍后自动重试')
      scheduleScriptRestart(script, rt)
    }
    for (const url of urls) {
      let win
      try {
        win = new BrowserWindow({
          show: false,
          width: 1024,
          height: 768,
          skipTaskbar: true,
          title: 'NewOJ 用户脚本',
          icon: windowIcon,
          webPreferences: {
            preload: userscriptPreloadPath,
            partition: 'newoj-script-' + script.id,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            backgroundThrottling: false,
            additionalArguments: ['--newoj-userscript=' + script.id],
          },
        })
      } catch (error) {
        failed++
        logLine(rt, '无法创建后台页面：' + (error?.message || error))
        allFailed()
        continue
      }
      const wcId = win.webContents.id
      rt.windows.push(win)
      const browser = scriptWindow(win, meta, url, (text) => logLine(rt, text))
      const connection = { scriptId: script.id, browser, ready: false }
      userscriptSenders.set(wcId, connection)
      win.webContents.session.setPermissionRequestHandler((_wc, _permission, done) => done(false))
      win.webContents.session.setPermissionCheckHandler(() => false)
      let injected = false
      let counted = false
      const failOnce = (reason) => {
        if (counted) return
        counted = true
        failed++
        logLine(rt, '无法打开 ' + url + '：' + reason)
        allFailed()
      }
      win.webContents.on('did-navigate', () => {
        injected = false
        connection.ready = false
      })
      win.webContents.on('dom-ready', () => {
        if (win.isDestroyed() || rt.stopRequested || scriptRuntimes.get(script.id) !== rt) return
        if (injected || !browser.allowed(win.webContents.getURL())) return
        const code = buildUserscriptShim(script) + '\n' + script.code + '\n;void 0'
        executeScript(win.webContents, code)
          .then(() => {
            if (rt.stopRequested || scriptRuntimes.get(script.id) !== rt) return
            connection.ready = true
            injected = true
            counted = true
            ok++
            logLine(rt, '已载入并注入：' + url)
            if (rt.state === 'starting' || rt.state === 'restarting') {
              rt.state = 'running'
              rt.started = Date.now()
              rt.error = ''
            }
          })
          .catch((error) => {
            if (rt.stopRequested || scriptRuntimes.get(script.id) !== rt) return
            const message = String(error?.message || error)
            logLine(rt, '脚本执行出错：' + message)
            counted = true
            rt.state = 'error'
            rt.error = '脚本执行出错：' + message.slice(0, 120)
          })
      })
      win.webContents.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
        if (!isMainFrame || code === -3) return
        failOnce(description || '错误 ' + code)
      })
      win.webContents.on('render-process-gone', (_event, details) => {
        if (rt.stopRequested) return
        failOnce('页面进程退出（' + (details?.reason || '异常') + '）')
      })
      win.on('closed', () => {
        userscriptSenders.delete(wcId)
        rt.windows = (rt.windows || []).filter((item) => item !== win)
        if (rt.stopRequested || scriptRuntimes.get(script.id) !== rt) return
        if (!injected) failOnce('页面已关闭')
        else if (!rt.windows.length) {
          const current = scriptStore.find((x) => x.id === script.id)
          if (current?.enabled) {
            rt.state = 'exited'
            rt.error = '后台页面已关闭，稍后重新载入'
            logLine(rt, rt.error)
            scheduleScriptRestart(current, rt)
          }
        }
      })
      try {
        win.loadURL(url).catch((error) => failOnce(error?.message || '加载失败'))
      } catch (error) {
        failOnce(error?.message || '加载失败')
      }
    }
  }

  function scheduleScriptRestart(script, rt) {
    if (!script?.enabled || rt.stopRequested) return
    if (scriptRuntimes.get(script.id) !== rt) return
    rt.restarts = (rt.restarts || 0) + 1
    const delay = Math.min(30000, 2000 * 2 ** Math.min(rt.restarts - 1, 4))
    rt.state = 'restarting'
    clearTimeout(rt.restartTimer)
    rt.restartTimer = setTimeout(() => {
      rt.restartTimer = null
      const current = scriptStore.find((x) => x.id === script.id)
      if (current?.enabled && !rt.stopRequested && scriptRuntimes.get(script.id) === rt) startScript(current)
    }, delay)
    rt.restartTimer.unref?.()
  }

  function startScript(script) {
    if (!script?.enabled) return
    let rt = scriptRuntimes.get(script.id)
    if (rt?.child || rt?.windows?.length) return
    if (!rt) {
      rt = { id: script.id, log: '', restarts: 0, state: 'stopped' }
      scriptRuntimes.set(script.id, rt)
    }
    clearTimeout(rt.restartTimer)
    rt.restartTimer = null
    rt.stopRequested = false
    rt.error = ''
    rt.state = 'starting'
    rt.pid = null
    rt.started = Date.now()
    if (script.kind === 'node' && isUserscript(script.code)) {
      startUserscriptScript(script, rt)
      return
    }
    rt.browser = false
    let file
    let program
    try {
      file = scriptFile(script.id, script.kind, script.code)
      if (script.kind === 'node') {
        for (const ext of ['mjs', 'cjs']) {
          if (!file.endsWith('.' + ext)) {
            try {
              unlinkSync(scriptFile(script.id, script.kind, ext === 'mjs' ? 'import x from "y"' : ''))
            } catch {}
          }
        }
      }
      writeFileSync(file, prepareScript(script.kind, script.code), 'utf8')
      program = interpreterFor(script.kind, {
        execPath: process.execPath,
        env: process.env,
        platform: process.platform,
      })
    } catch (error) {
      rt.state = 'error'
      rt.error = error?.message || '无法准备脚本文件。'
      logLine(rt, rt.error)
      scheduleScriptRestart(script, rt)
      return
    }
    let child
    try {
      child = spawn(program.command, program.args(file), {
        cwd: app.getPath('home'),
        env: program.batchFile ? { ...program.env, NEWOJ_BATCH_FILE: file } : program.env,
        windowsVerbatimArguments: !!program.batchFile,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      rt.state = 'error'
      rt.error = scriptErrorHint(script.kind, program.command, error)
      logLine(rt, rt.error)
      scheduleScriptRestart(script, rt)
      return
    }
    rt.child = child
    rt.pid = child.pid
    rt.state = 'running'
    rt.started = Date.now()
    logLine(rt, '启动 ' + script.name)
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => appendScriptLog(rt, chunk))
    child.stderr.on('data', (chunk) => appendScriptLog(rt, chunk))
    const settle = (error, code, signal) => {
      if (rt.child !== child) return
      rt.child = null
      rt.pid = null
      if (scriptRuntimes.get(script.id) !== rt) return
      if (rt.stopRequested) {
        rt.stopRequested = false
        rt.state = 'stopped'
        logLine(rt, '已停止')
        return
      }
      const current = scriptStore.find((x) => x.id === script.id)
      if (!current?.enabled) {
        rt.state = 'stopped'
        return
      }
      if (error) {
        rt.state = 'error'
        rt.error = error
      } else {
        rt.state = 'exited'
        rt.error =
          code && code !== 0
            ? '进程退出（退出码 ' + code + '）'
            : signal
              ? '进程被终止（' + signal + '）'
              : '进程已退出'
      }
      logLine(rt, rt.error + '，稍后自动重启')
      if (Date.now() - rt.started > 60000) rt.restarts = 0
      scheduleScriptRestart(current, rt)
    }
    child.on('error', (error) => {
      settle(scriptErrorHint(script.kind, program.command, error), null, null)
    })
    // Inherited output pipes can remain open after a process exits.
    child.once('exit', (code, signal) => settle('', code, signal))
    child.once('close', (code, signal) => settle('', code, signal))
  }

  function stopScriptProcess(id) {
    const rt = scriptRuntimes.get(id)
    if (!rt) return
    clearTimeout(rt.restartTimer)
    rt.restartTimer = null
    rt.stopRequested = true
    if (rt.browser) {
      closeRuntimeWindows(rt)
      rt.state = 'stopped'
      rt.pid = null
      logLine(rt, '已停止')
      return
    }
    const child = rt.child
    if (!child) {
      rt.state = 'stopped'
      rt.pid = null
      return
    }
    rt.state = 'stopping'
    killTree(child)
  }

  function detachScriptChild(rt) {
    clearTimeout(rt.restartTimer)
    rt.restartTimer = null
    rt.stopRequested = true
    const child = rt.child
    rt.child = null
    rt.pid = null
    if (child) killTree(child)
    closeRuntimeWindows(rt)
  }

  function refreshScriptProcess(script) {
    const old = scriptRuntimes.get(script.id)
    if (old) detachScriptChild(old)
    if (!script.enabled) {
      if (old) {
        old.state = 'stopped'
        old.started = 0
        old.error = ''
      }
      return
    }
    const rt = old || { id: script.id, log: '', restarts: 0 }
    rt.state = 'stopped'
    rt.stopRequested = false
    rt.restarts = 0
    rt.error = ''
    rt.started = 0
    scriptRuntimes.set(script.id, rt)
    startScript(script)
  }

  function startEnabledScripts() {
    for (const script of scriptStore) if (script.enabled) startScript(script)
  }

  function shutdownScripts() {
    for (const rt of scriptRuntimes.values()) {
      clearTimeout(rt.restartTimer)
      rt.restartTimer = null
      rt.stopRequested = true
      const child = rt.child
      rt.child = null
      rt.pid = null
      if (child) killTree(child)
      closeRuntimeWindows(rt)
      rt.state = 'stopped'
    }
  }

  function listScripts() {
    if (scriptStoreError) return { ok: false, scripts: [], error: scriptStoreError }
    return {
      ok: true,
      scripts: scriptStore.map((script) => ({
        id: script.id,
        name: script.name,
        kind: script.kind,
        enabled: script.enabled,
        created: script.created,
        userscript: script.kind === 'node' && isUserscript(script.code),
        status: scriptStatus(script.id),
      })),
    }
  }

  function getScript(id) {
    const script = scriptStore.find((x) => x.id === id)
    if (!script) return { ok: false, error: '脚本不存在。' }
    return {
      ok: true,
      script: {
        ...script,
        userscript: script.kind === 'node' && isUserscript(script.code),
        status: scriptStatus(script.id),
      },
    }
  }

  function saveScript(payload) {
    const { id, name, kind, code, enabled } = payload || {}
    if (!SCRIPT_KINDS.includes(kind)) return { ok: false, error: '不支持的脚本类型。' }
    if (typeof code !== 'string' || !code.trim()) return { ok: false, error: '脚本内容为空。' }
    if (code.length > SCRIPT_LIMIT) return { ok: false, error: '脚本内容超过 ' + SCRIPT_LIMIT + ' 个字符。' }
    const cleanName = (typeof name === 'string' ? name.trim() : '').slice(0, 60) || '未命名脚本'
    const existing = typeof id === 'string' ? scriptStore.find((x) => x.id === id) : null
    if (id && !existing) return { ok: false, error: '脚本不存在。' }
    if (!existing && scriptStore.length >= 30) return { ok: false, error: '最多保存 30 个全局脚本。' }
    const script = {
      id: existing?.id || randomBytes(6).toString('hex'),
      name: cleanName,
      kind,
      code,
      enabled: typeof enabled === 'boolean' ? enabled : (existing?.enabled ?? false),
      created: existing?.created ?? Date.now(),
    }
    const next = existing
      ? scriptStore.map((item) => (item === existing ? script : item))
      : [...scriptStore, script]
    const failure = commitScripts(next)
    if (failure) return failure
    refreshScriptProcess(script)
    return { ok: true, id: script.id }
  }

  function toggleScript(id, enabled) {
    const script = scriptStore.find((x) => x.id === id)
    if (!script) return { ok: false, error: '脚本不存在。' }
    const value = !!enabled
    if (script.enabled === value) return { ok: true }
    const updated = { ...script, enabled: value }
    const failure = commitScripts(scriptStore.map((item) => (item === script ? updated : item)))
    if (failure) return failure
    if (value) refreshScriptProcess(updated)
    else stopScriptProcess(id)
    return { ok: true }
  }

  function deleteScript(id) {
    const index = scriptStore.findIndex((x) => x.id === id)
    if (index === -1) return { ok: false, error: '脚本不存在。' }
    const removed = scriptStore[index]
    const failure = commitScripts(scriptStore.filter((item) => item.id !== id))
    if (failure) return failure
    const rt = scriptRuntimes.get(id)
    if (rt) {
      detachScriptChild(rt)
      scriptRuntimes.delete(id)
    }
    try {
      unlinkSync(scriptFile(id, removed.kind, removed.code))
    } catch {}
    if (userscriptValues[id]) {
      delete userscriptValues[id]
      saveUserscriptValues()
    }
    return { ok: true }
  }

  function registerIpc() {
    ipcMain.handle('newoj:script-page', (event, id) => {
      if (!isTrusted(event)) return { ok: false }
      const windows = scriptRuntimes.get(id)?.windows || []
      const win =
        windows.find((w) => !w.isDestroyed() && userscriptSenders.get(w.webContents.id)?.ready) ||
        windows.find((w) => !w.isDestroyed())
      if (!win) return { ok: false, error: '页面尚未就绪，请检查脚本日志或网络。' }
      win.setSkipTaskbar(false)
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
      return { ok: true }
    })
    ipcMain.on('newoj:userscript-sync', (event, payload) => {
      const { scriptId, browser } = userscriptSenders.get(event.sender.id) || {}
      if (
        !scriptId ||
        !payload ||
        payload.id !== scriptId ||
        event.senderFrame !== event.sender.mainFrame ||
        !browser.allowed(event.senderFrame.url)
      ) {
        event.returnValue = undefined
        return
      }
      const { op, key, value, fallback } = payload
      let result
      try {
        if (op === 'get') {
          const store = userscriptValues[scriptId]
          result = store && Object.prototype.hasOwnProperty.call(store, key) ? store[key] : fallback
        } else if (op === 'set') {
          if (key && key !== '__proto__') {
            if (!userscriptValues[scriptId] || typeof userscriptValues[scriptId] !== 'object')
              userscriptValues[scriptId] = {}
            userscriptValues[scriptId][key] = value
            saveUserscriptValues()
          }
          result = true
        } else if (op === 'delete') {
          const store = userscriptValues[scriptId]
          if (store && key) {
            delete store[key]
            saveUserscriptValues()
          }
          result = true
        } else if (op === 'list') {
          result = Object.keys(userscriptValues[scriptId] || {})
        } else if (op === 'menu') {
          userscriptMenuSeq += 1
          result = userscriptMenuSeq
          browser.register(result, String(payload.name))
        } else if (op === 'unmenu') {
          browser.remove(payload.command)
          result = true
        } else if (op === 'prompt') {
          askText(
            BrowserWindow.fromWebContents(event.sender),
            '用户脚本 · ' + new URL(event.sender.getURL()).host,
            payload.label,
            payload.initial
          )
            .then((answer) => {
              event.returnValue = answer
            })
            .catch(() => {
              event.returnValue = null
            })
          return
        } else if (op === 'open') {
          if (typeof payload.url === 'string' && /^https?:\/\//i.test(payload.url))
            shell.openExternal(payload.url).catch(() => {})
          result = true
        } else if (op === 'notify') {
          const options = payload.options && typeof payload.options === 'object' ? payload.options : {}
          const text = String(options.text || options.title || '').slice(0, 300)
          if (text) {
            const rt = scriptRuntimes.get(scriptId)
            if (rt) logLine(rt, '通知：' + text)
            if (Notification.isSupported()) {
              const script = scriptStore.find((x) => x.id === scriptId)
              const notification = new Notification({
                title: String(options.title || script?.name || 'NewOJ 用户脚本').slice(0, 80),
                body: text,
                icon: windowIcon,
              })
              const command = ++userscriptMenuSeq
              const sender = event.sender
              notification.once('click', () => {
                if (!sender.isDestroyed()) sender.send('newoj:script-command', command)
              })
              notification.show()
              result = command
            }
          }
        } else if (op === 'clipboard') {
          clipboard.writeText(String(payload.text ?? ''))
          result = true
        } else if (op === 'log') {
          const rt = scriptRuntimes.get(scriptId)
          if (rt) logLine(rt, String(payload.message ?? ''))
          result = true
        }
      } catch {}
      event.returnValue = result
    })

    ipcMain.handle('newoj:api', async (event, payload) => {
      if (!isTrusted(event)) {
        return { ok: false, status: 403, data: { error: '未授权的请求。' } }
      }
      const { action, params = {}, token } = payload || {}
      return handleAction(action, params, token)
    })

    ipcMain.handle('newoj:set-browser-mode', async (event, enabled) => {
      if (!isTrusted(event)) return { ok: false }
      const ok = await switchMode(!!enabled)
      return { ok }
    })

    ipcMain.handle('newoj:check-updates', (event) => {
      if (!isTrusted(event)) return { ok: false }
      checkForUpdates(true)
      return { ok: true }
    })

    ipcMain.handle('newoj:install-update', (event) => {
      if (!isTrusted(event) || !downloadedUpdate) return { ok: false }
      return quitAndInstallUpdate()
    })

    ipcMain.handle('newoj:get-update-state', (event) => {
      if (!isTrusted(event)) return { phase: 'idle', version: '', percent: 0 }
      return updateState
    })

    ipcMain.handle('newoj:set-update-source', (event, mode, url) => {
      if (!isTrusted(event) || !modes.includes(mode) || typeof url !== 'string') return { ok: false }
      if (runningCheck || installing || readyUpdate) return { ok: false, error: '有更新任务正在进行' }
      let base
      try {
        base = customBase(url)
      } catch (e) {
        return { ok: false, error: e.message }
      }
      if (mode === 'custom' && !base) return { ok: false, error: '请先填写更新目录' }
      config.updateMode = mode
      config.updateUrl = base
      saveConfigNow()
      failures = 0
      setUpdateState({
        mode,
        customUrl: base,
        phase: 'idle',
        message: '',
        source: '',
        version: '',
        percent: 0,
      })
      scheduleAutoUpdateCheck(1200)
      return { ok: true, customUrl: base }
    })

    ipcMain.handle('newoj:import-update', async (event) => {
      if (!isTrusted(event) || runningCheck || readyUpdate || !mainWindow) return { ok: false }
      clearTimeout(autoUpdateTimer)
      try {
        const choice = await dialog.showOpenDialog(mainWindow, {
          title: '选择与安装包放在一起的 newoj.json 签名清单',
          filters: [{ name: 'NewOJ 更新清单', extensions: ['json'] }],
          properties: ['openFile'],
        })
        if (choice.canceled) return { ok: false }
        const path = choice.filePaths[0]
        if (basename(path) !== 'newoj.json') return { ok: false, error: '请选择 newoj.json' }
        void checkForUpdates(true, dirname(path))
        return { ok: true }
      } finally {
        if (!runningCheck) scheduleAutoUpdateCheck()
      }
    })

    ipcMain.handle('newoj:set-auto-update', (event, enabled) => {
      if (!isTrusted(event)) return { ok: false }
      const value = !!enabled
      config.autoUpdate = value
      saveConfig()
      if (value) scheduleAutoUpdateCheck()
      else {
        clearTimeout(autoUpdateTimer)
        autoUpdateTimer = null
      }
      return { ok: true }
    })

    ipcMain.handle('newoj:set-auto-login', (event, enabled) => {
      if (!isTrusted(event)) return { ok: false }
      const value = !!enabled
      config.autoLogin = value
      saveConfigNow()
      if (!value) clearCredentials()
      return { ok: true }
    })

    ipcMain.handle('newoj:login-with-saved', async (event) => {
      if (!isTrusted(event)) return { ok: false, status: 403, data: { error: '未授权的请求。' } }
      if (config.autoLogin === false) return { ok: false }
      const saved = await readCredentials()
      if (!saved) return { ok: false }
      const result = await handleAction('login', { user: saved.user, password: saved.password })
      if (result.status === 401) clearCredentials()
      return result
    })

    ipcMain.handle('newoj:open-code', async (event) => {
      if (!isTrusted(event) || !mainWindow) return null
      const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
        title: '导入代码（替换当前题目的代码草稿）',
        properties: ['openFile'],
        filters: [
          { name: 'C/C++ 代码', extensions: ['c', 'cc', 'cpp', 'cxx', 'h', 'hpp'] },
          { name: '所有文件', extensions: ['*'] },
        ],
      })
      const file = filePaths?.[0]
      if (canceled || !file) return null
      try {
        const info = await stat(file)
        if (info.size > 2_000_000) return { error: '文件超过 2 MB，无法导入。' }
        const buffer = await readFile(file)
        let content
        try {
          content = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
        } catch {
          try {
            content = new TextDecoder('gbk').decode(buffer)
          } catch {
            content = buffer.toString('utf8')
          }
        }
        return { name: basename(file), content: content.replace(/^\uFEFF/, '') }
      } catch {
        return { error: '无法读取所选文件。' }
      }
    })

    ipcMain.handle('newoj:save-code', async (event, payload) => {
      if (!isTrusted(event) || !mainWindow) return null
      const { source, name } = payload || {}
      if (typeof source !== 'string') return { error: '没有可导出的代码。' }
      const safeName = typeof name === 'string' && /^[\w.-]{1,60}$/.test(name) ? name : 'main.cpp'
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: '导出代码',
        defaultPath: join(app.getPath('documents'), safeName),
        filters: [
          { name: 'C/C++ 代码', extensions: ['cpp', 'c', 'cc', 'cxx', 'txt'] },
          { name: '所有文件', extensions: ['*'] },
        ],
      })
      if (canceled || !filePath) return null
      try {
        await writeFile(filePath, source, 'utf8')
        return { path: filePath }
      } catch {
        return { error: '无法保存文件。' }
      }
    })

    ipcMain.handle('newoj:scripts-list', (event) => {
      if (!isTrusted(event)) return { ok: false, scripts: [] }
      return listScripts()
    })

    ipcMain.handle('newoj:scripts-get', (event, id) => {
      if (!isTrusted(event)) return { ok: false, error: '未授权的请求。' }
      return getScript(id)
    })

    ipcMain.handle('newoj:scripts-save', (event, payload) => {
      if (!isTrusted(event)) return { ok: false, error: '未授权的请求。' }
      return saveScript(payload)
    })

    ipcMain.handle('newoj:scripts-delete', (event, id) => {
      if (!isTrusted(event)) return { ok: false, error: '未授权的请求。' }
      return deleteScript(id)
    })

    ipcMain.handle('newoj:scripts-toggle', (event, id, enabled) => {
      if (!isTrusted(event)) return { ok: false, error: '未授权的请求。' }
      return toggleScript(id, enabled)
    })

    ipcMain.handle('newoj:scripts-import', async (event) => {
      if (!isTrusted(event) || !mainWindow) return null
      const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
        title: '导入全局脚本文件',
        properties: ['openFile'],
        filters: [
          { name: '脚本文件', extensions: ['ps1', 'js', 'mjs', 'cjs', 'cmd', 'bat', 'py', 'txt'] },
          { name: '所有文件', extensions: ['*'] },
        ],
      })
      const file = filePaths?.[0]
      if (canceled || !file) return null
      try {
        const info = await stat(file)
        if (info.size > 1_000_000) return { error: '文件超过 1 MB，无法导入。' }
        const buffer = await readFile(file)
        let content
        try {
          content = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
        } catch {
          try {
            content = new TextDecoder('gbk').decode(buffer)
          } catch {
            content = buffer.toString('utf8')
          }
        }
        const clean = content.replace(/^\uFEFF/, '')
        const meta = parseUserscript(clean)
        const name = (meta?.name || basename(file).replace(/\.[^.]+$/, ''))
          .replace(/[\\/:*?"<>|]/g, '')
          .trim()
          .slice(0, 60)
        return {
          name,
          content: clean,
          kind: scriptKindFromName(file),
        }
      } catch {
        return { error: '无法读取所选文件。' }
      }
    })

    ipcMain.handle('newoj:open-data-dir', async (event) => {
      if (!isTrusted(event)) return
      await shell.openPath(app.getPath('userData'))
    })

    ipcMain.on('newoj:theme', (event, dark) => {
      if (!isTrusted(event)) return
      const value = !!dark
      config.dark = value
      saveConfig()
      applyTheme(value)
    })

    ipcMain.on('newoj:notify', (event, payload) => {
      if (!isTrusted(event) || !Notification.isSupported()) return
      const title = String(payload?.title || 'NewOJ').slice(0, 80)
      const body = String(payload?.body || '').slice(0, 200)
      const notification = new Notification({
        title,
        body,
        icon: windowIcon,
      })
      notification.on('click', () => {
        if (!mainWindow) return
        if (mainWindow.isMinimized()) mainWindow.restore()
        mainWindow.show()
        mainWindow.focus()
      })
      notification.show()
      if (mainWindow && !mainWindow.isFocused()) mainWindow.flashFrame(true)
    })

    setInterval(() => {
      const cutoff = Date.now() - 3600000
      for (const [key, entry] of sessions) if (entry.seen < cutoff) dropSession(key)
    }, 60000).unref()
  }

  app.on('second-instance', (_event, argv) => {
    if (config.browserMode) {
      if (!Array.isArray(argv) || !argv.includes('--autostart')) openBrowser()
      return
    }
    showMainWindow()
  })

  app.whenReady().then(async () => {
    loadConfig()
    registerProtocol()
    registerIpc()
    buildMenu()
    setupUpdater()
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
      const trusted = webContents.getURL().startsWith(SCHEME + '://' + HOST + '/')
      const allowed = new Set(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen'])
      callback(trusted && allowed.has(permission))
    })
    createTray()
    if (config.browserMode) {
      applyAutoStart(true)
      await startBrowserServer()
      if (!process.argv.includes('--autostart')) openBrowser()
    } else {
      applyAutoStart(false)
      createWindow()
    }
    startEnabledScripts()
    scheduleAutoUpdateCheck()
  })

  app.on('window-all-closed', () => {
    saveConfigNow()
    if (config.browserMode) return
    // Closing the window hides it in the tray; only quit when requested.
    if (process.platform !== 'darwin' && quitting) app.quit()
  })

  app.on('activate', () => {
    if (!config.browserMode) showMainWindow()
  })

  app.on('before-quit', (event) => {
    quitting = true
    if (
      !allowQuit &&
      readyUpdate &&
      !process.env.NEWOJ_USER_DATA &&
      (installing || config.autoUpdate !== false)
    ) {
      event.preventDefault()
      if (!installing) void quitAndInstallUpdate(false)
      return
    }
    runningCheck?.abort()
    clearTimeout(saveTimer)
    clearTimeout(autoUpdateTimer)
    shutdownScripts()
    saveConfigNow()
    if (browserServer) {
      try {
        browserServer.close()
      } catch {}
      browserServer = null
    }
  })
}
