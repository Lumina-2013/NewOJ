const { contextBridge, ipcRenderer } = require('electron')
window.addEventListener('online', () => ipcRenderer.send('newoj:online'))

function arg(name) {
  const prefix = '--' + name + '='
  const hit = process.argv.find((item) => item.startsWith(prefix))
  return hit ? hit.slice(prefix.length) : ''
}

const menuHandlers = new Set()
const toastHandlers = new Set()
const updateHandlers = new Set()

ipcRenderer.on('newoj:menu', (_event, action) => {
  for (const handler of menuHandlers) {
    try {
      handler(action)
    } catch {}
  }
})

ipcRenderer.on('newoj:toast', (_event, text) => {
  for (const handler of toastHandlers) {
    try {
      handler(text)
    } catch {}
  }
})

ipcRenderer.on('newoj:update-state', (_event, state) => {
  for (const handler of updateHandlers) {
    try {
      handler(state)
    } catch {}
  }
})

contextBridge.exposeInMainWorld('newojDesktop', {
  isDesktop: true,
  platform: arg('newoj-platform') || 'win32',
  version: arg('newoj-version') || '',
  systemDark: arg('newoj-dark') === '1',
  browserMode: arg('newoj-browser-mode') === '1',
  autoUpdate: arg('newoj-auto-update') !== '0',
  autoLogin: arg('newoj-auto-login') !== '0',
  api: (action, params, token) => {
    let payload = params
    if (typeof params === 'string') {
      try {
        payload = JSON.parse(params)
      } catch {
        return Promise.resolve({ ok: false, status: 400, data: { error: '请求参数不正确。' } })
      }
    }
    return ipcRenderer.invoke('newoj:api', { action, params: payload, token })
  },
  openCode: () => ipcRenderer.invoke('newoj:open-code'),
  saveCode: (source, name) => ipcRenderer.invoke('newoj:save-code', { source, name }),
  openDataDir: () => ipcRenderer.invoke('newoj:open-data-dir'),
  setBrowserMode: (enabled) => ipcRenderer.invoke('newoj:set-browser-mode', !!enabled),
  checkForUpdates: () => ipcRenderer.invoke('newoj:check-updates'),
  setUpdateSource: (mode, url) => ipcRenderer.invoke('newoj:set-update-source', mode, url),
  importUpdate: () => ipcRenderer.invoke('newoj:import-update'),
  setAutoUpdate: (enabled) => ipcRenderer.invoke('newoj:set-auto-update', !!enabled),
  setAutoLogin: (enabled) => ipcRenderer.invoke('newoj:set-auto-login', !!enabled),
  loginWithSaved: () => ipcRenderer.invoke('newoj:login-with-saved'),
  installUpdate: () => ipcRenderer.invoke('newoj:install-update'),
  openScriptPage: (id) => ipcRenderer.invoke('newoj:script-page', id),
  listScripts: () => ipcRenderer.invoke('newoj:scripts-list'),
  getScript: (id) => ipcRenderer.invoke('newoj:scripts-get', id),
  saveScript: (script) => ipcRenderer.invoke('newoj:scripts-save', script),
  deleteScript: (id) => ipcRenderer.invoke('newoj:scripts-delete', id),
  toggleScript: (id, enabled) => ipcRenderer.invoke('newoj:scripts-toggle', id, !!enabled),
  importScript: () => ipcRenderer.invoke('newoj:scripts-import'),
  getUpdateState: () => ipcRenderer.invoke('newoj:get-update-state'),
  onUpdateState: (handler) => {
    updateHandlers.add(handler)
    return () => updateHandlers.delete(handler)
  },
  setTheme: (dark) => ipcRenderer.send('newoj:theme', !!dark),
  notify: (title, body) => ipcRenderer.send('newoj:notify', { title, body }),
  onMenu: (handler) => {
    menuHandlers.add(handler)
    return () => menuHandlers.delete(handler)
  },
  onToast: (handler) => {
    toastHandlers.add(handler)
    return () => toastHandlers.delete(handler)
  },
})
