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

// Share the GM adapter only with NewOJ's isolated userscript, never the site.
const commands = new Map()
ipcRenderer.on('newoj:script-command', (_event, id) => commands.get(id)?.())
contextBridge.exposeInIsolatedWorld(1041, '__newojUserScript', {
  gmGetValue: (key, fallback) => call('get', { key: String(key), fallback }),
  gmSetValue: (key, value) => call('set', { key: String(key), value }),
  gmDeleteValue: (key) => call('delete', { key: String(key) }),
  gmListValues: () => call('list'),
  gmRegisterMenu: (name, callback) => {
    const id = call('menu', { name: String(name) })
    if (id && typeof callback === 'function') commands.set(id, callback)
    return id
  },
  gmUnregisterMenu: (id) => {
    commands.delete(id)
    call('unmenu', { command: id })
  },
  prompt: (label, initial) => call('prompt', { label: String(label), initial: String(initial ?? '') }),
  gmOpenInTab: (url) => call('open', { url: String(url) }),
  gmNotification: (options) => {
    const { title, text, onclick } = options
    const id = call('notify', { options: { title, text } })
    if (id && typeof onclick === 'function')
      commands.set(id, () => {
        commands.delete(id)
        onclick()
      })
  },
  gmSetClipboard: (text) => call('clipboard', { text: String(text) }),
  gmLog: (message) => call('log', { message: String(message).slice(0, 4000) }),
})
