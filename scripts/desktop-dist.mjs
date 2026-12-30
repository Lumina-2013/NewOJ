import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const env = {
  ...process.env,
  ELECTRON_MIRROR: process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/',
  ELECTRON_BUILDER_BINARIES_MIRROR:
    process.env.ELECTRON_BUILDER_BINARIES_MIRROR ||
    'https://npmmirror.com/mirrors/electron-builder-binaries/',
  CSC_IDENTITY_AUTO_DISCOVERY: process.env.CSC_IDENTITY_AUTO_DISCOVERY || 'false',
}

function run(command, args) {
  let file = command
  let list = args
  if (process.platform === 'win32' && /\.(?:cmd|bat)$/i.test(command)) {
    file = process.env.ComSpec || 'cmd.exe'
    list = ['/d', '/s', '/c', [command, ...args].join(' ')]
  }
  const result = spawnSync(file, list, { cwd: root, env, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

run(process.execPath, ['scripts/ensure-electron.mjs'])
run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'])
run(process.execPath, ['scripts/build-electron.mjs'])
run(process.execPath, [
  'node_modules/electron-builder/out/cli/cli.js',
  '--win',
  'nsis',
  '--x64',
  '--publish',
  'never',
])
const { version } = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
console.log(`\n安装包已生成：release/NewOJ-Setup-${version}-x64.exe`)
console.log('正式发布前需签署 newoj.json 清单。建议使用 npm run desktop:prepare 完成打包与验证。')
