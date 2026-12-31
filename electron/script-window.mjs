import { BrowserWindow, Menu, shell, dialog } from 'electron'
import { matchesPage } from './userscripts.mjs'

// No APIs in the website's world. The isolated script can still query and
// update the shared DOM. See userscript-preload.cjs for the matching world ID.
export const scriptWorld = 1041
export function executeScript(contents, code) {
  return contents.executeJavaScriptInIsolatedWorld(scriptWorld, [{ code }])
}

// Electron does not implement window.prompt. The input lives in its own
// sandboxed modal document. User strings are passed as data, never HTML.
export async function askText(parent, title, label, initial = '') {
  if (!parent?.isVisible()) return null
  const box = new BrowserWindow({
    parent,
    modal: true,
    show: false,
    title,
    width: 500,
    height: 250,
    resizable: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  })
  box.setMenu(null)
  const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';form-action 'none'">
 <style>body{font:14px system-ui;margin:22px;color:#16324a}label{display:block;max-height:67px;overflow:auto;white-space:pre-line}input{box-sizing:border-box;width:100%;padding:10px;border:1px solid #bdd4e1;border-radius:8px;margin:14px 0;outline-color:#17638b}footer{text-align:right}button{padding:8px 20px;border:none;border-radius:8px;margin-left:8px}button:last-child{color:white;background:#105881}</style>
 <form><label for="v"></label><input id="v" maxlength="4096" autocomplete="off"><footer><button type="button">取消</button><button>确定</button></footer></form>`
  const done = new Promise((resolve) => box.once('closed', () => resolve(null)))
  try {
    await box.loadURL('data:text/html;charset=UTF-8,' + encodeURIComponent(html))
    box.show()
    const answer = box.webContents.executeJavaScript(`new Promise(resolve=>{
   const input=document.querySelector('input')
   document.querySelector('label').textContent=${JSON.stringify(label)}
   input.value=${JSON.stringify(initial)}
   input.focus();input.select()
   document.querySelector('form').onsubmit=e=>{e.preventDefault();resolve(input.value)}
   document.querySelector('button').onclick=()=>resolve(null)
   onkeydown=e=>{if(e.key==='Escape')resolve(null)}
  })`)
    return await Promise.race([done, answer])
  } catch {
    return null
  } finally {
    if (!box.isDestroyed()) box.destroy()
  }
}

export function scriptWindow(win, meta, home, log) {
  const wc = win.webContents
  const commands = new Map()
  const allowed = (url) => matchesPage(meta, url)
  async function navigate() {
    const next = await askText(win, '前往页面', '输入与此脚本匹配的网址', wc.getURL() || home)
    if (!next) return
    const url = next.trim()
    if (!allowed(url)) {
      await dialog.showMessageBox(win, { message: '网址不在脚本的匹配范围内', detail: home })
      return
    }
    wc.loadURL(url).catch(() => log('页面加载失败'))
  }
  function update() {
    if (win.isDestroyed()) return
    const nav = wc.navigationHistory
    win.setMenu(
      Menu.buildFromTemplate([
        {
          label: '页面',
          submenu: [
            { label: '前往网址…', accelerator: 'Ctrl+L', click: navigate },
            { label: '起始页', click: () => wc.loadURL(home).catch(() => {}) },
            {
              label: '后退',
              accelerator: 'Alt+Left',
              click: () => {
                if (nav.canGoBack()) nav.goBack()
              },
            },
            {
              label: '前进',
              accelerator: 'Alt+Right',
              click: () => {
                if (nav.canGoForward()) nav.goForward()
              },
            },
            { label: '刷新', accelerator: 'Ctrl+R', click: () => wc.reload() },
            { label: '隐藏窗口', accelerator: 'Ctrl+W', click: () => win.close() },
          ],
        },
        {
          label: '脚本菜单',
          submenu: commands.size
            ? [...commands].map(([id, label]) => ({
                label,
                click: () => wc.send('newoj:script-command', id),
              }))
            : [{ label: '暂无命令', enabled: false }],
        },
      ])
    )
  }
  const external = (url) => {
    if (win.isVisible() && /^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => log('打开链接失败'))
  }
  wc.on('will-navigate', (e, url) => {
    if (!allowed(url)) {
      e.preventDefault()
      external(url)
    }
  })
  wc.on('will-redirect', (e, url, _inPlace, main) => {
    if (main && !allowed(url)) e.preventDefault()
  })
  wc.setWindowOpenHandler(({ url }) => {
    external(url)
    return { action: 'deny' }
  })
  wc.on('did-navigate', () => {
    commands.clear()
    update()
  })
  wc.on('did-navigate-in-page', (_, url, main) => {
    if (main && allowed(url))
      executeScript(wc, "window.dispatchEvent(new Event('urlchange'))").catch(() => {})
  })
  wc.on('page-title-updated', (event, title) => {
    event.preventDefault()
    win.setTitle(new URL(wc.getURL() || home).host + '  ·  ' + title + '  —  NewOJ')
  })
  wc.on('context-menu', (_, p) => {
    const items = [{ label: '前往网址…', click: navigate }, { role: 'copy' }, { role: 'paste' }]
    if (p.linkURL) items.push({ label: '在浏览器中打开链接', click: () => external(p.linkURL) })
    Menu.buildFromTemplate(items).popup({ window: win })
  })
  win.on('close', (event) => {
    event.preventDefault()
    win.hide()
    win.setSkipTaskbar(true)
  })
  update()
  return {
    allowed,
    register(id, name) {
      commands.set(id, name.slice(0, 110).replaceAll('&', '&&'))
      update()
    },
    remove(id) {
      commands.delete(id)
      update()
    },
  }
}
