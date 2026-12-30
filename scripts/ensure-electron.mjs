import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const binary = resolve(
  root,
  'node_modules/electron/dist',
  process.platform === 'win32' ? 'electron.exe' : 'electron'
)
if (existsSync(binary)) process.exit(0)

console.log('未找到 Electron 运行时，正在下载…')
const result = spawnSync(process.execPath, [resolve(root, 'node_modules/electron/install.js')], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    ELECTRON_MIRROR: process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/',
  },
})
process.exit(result.status ?? 1)
