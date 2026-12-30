const { contextBridge, ipcRenderer } = require('electron')

const arg = process.argv.find((item) => item.startsWith('--newoj-userscript='))
const scriptId = arg ? arg.slice('--newoj-userscript='.length) : ''

function call(op, payload = {}) {
  try {
    return ipcRenderer.sendSync('newoj:userscript-sync', { id: scriptId, op, ...payload })
  } catch {
    return undefined
  }
}

contextBridge.exposeInMainWorld('__newojUserScript', {
  gmGetValue: (key, fallback) => call('get', { key: String(key), fallback }),
  gmSetValue: (key, value) => call('set', { key: String(key), value }),
  gmDeleteValue: (key) => call('delete', { key: String(key) }),
  gmListValues: () => call('list'),
  gmRegisterMenu: (name) => call('menu', { name: String(name) }),
  gmOpenInTab: (url) => call('open', { url: String(url) }),
  gmNotification: (options) => call('notify', { options }),
  gmSetClipboard: (text) => call('clipboard', { text: String(text) }),
  gmLog: (message) => call('log', { message: String(message).slice(0, 4000) }),
})
