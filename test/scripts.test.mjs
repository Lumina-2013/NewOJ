import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  SCRIPT_KINDS,
  interpreterFor,
  nodeScriptExtension,
  prepareScript,
  scriptExtension,
  scriptKindFromName,
} from '../electron/scripts.mjs'

test('脚本类型、扩展名和来源文件识别', () => {
  assert.deepEqual(SCRIPT_KINDS, ['powershell', 'node', 'batch', 'python'])
  assert.equal(scriptExtension('powershell'), 'ps1')
  assert.equal(scriptExtension('node'), 'mjs')
  assert.equal(scriptExtension('batch'), 'cmd')
  assert.equal(scriptExtension('python'), 'py')
  assert.equal(scriptKindFromName('C:\\work\\demo.ps1'), 'powershell')
  assert.equal(scriptKindFromName('demo.js'), 'node')
  assert.equal(scriptKindFromName('demo.CJS'), 'node')
  assert.equal(scriptKindFromName('demo.BAT'), 'batch')
  assert.equal(scriptKindFromName('demo.py'), 'python')
  assert.equal(scriptKindFromName('demo.txt'), '')
  assert.equal(scriptKindFromName(''), '')
})

test('脚本编码与换行预处理', () => {
  const ps = prepareScript('powershell', '\uFEFFWrite-Output "你好"\nGet-Date')
  assert.equal(ps.charCodeAt(0), 0xfeff)
  assert.match(ps, /\[Console\]::OutputEncoding/)
  assert.ok(ps.includes('Write-Output "你好"\r\nGet-Date'))
  assert.ok(!ps.includes('\uFEFFWrite'))
  const cmd = prepareScript('batch', 'echo 你好\necho ok')
  assert.ok(cmd.startsWith('@chcp 65001 >nul\r\n'))
  assert.ok(cmd.includes('echo 你好\r\necho ok'))
  assert.equal(prepareScript('node', 'console.log(1)\r\n'), 'console.log(1)\r\n')
})

test('Node 脚本按写法选择 CommonJS 或 ES 模块扩展名', () => {
  assert.equal(nodeScriptExtension('const fs = require("fs")\nconsole.log(fs.existsSync("."))'), 'cjs')
  assert.equal(nodeScriptExtension('import os from "node:os"\nconsole.log(os.homedir())'), 'mjs')
  assert.equal(nodeScriptExtension('export default function () {}'), 'mjs')
  assert.equal(nodeScriptExtension('// import x from "y"\nsetInterval(() => {}, 1000)'), 'cjs')
  assert.equal(nodeScriptExtension('/* export const a = 1 */\nconsole.log("ok")'), 'cjs')
  assert.equal(nodeScriptExtension('setInterval(() => {}, 1000)'), 'cjs')
})

test('解释器使用当前账户环境并可运行 Node 脚本', () => {
  const env = { PATH: process.env.PATH, ELECTRON_RUN_AS_NODE: '0', ComSpec: 'cmd.exe' }
  const node = interpreterFor('node', { execPath: process.execPath, env, platform: 'win32' })
  assert.equal(node.command, process.execPath)
  assert.equal(node.env.ELECTRON_RUN_AS_NODE, '1')
  assert.equal(env.ELECTRON_RUN_AS_NODE, '0')
  const ps = interpreterFor('powershell', { execPath: process.execPath, env, platform: 'win32' })
  assert.equal(ps.command, 'powershell.exe')
  assert.deepEqual(ps.args('C:\\tmp\\a.ps1'), [
    '-NoLogo',
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    'C:\\tmp\\a.ps1',
  ])
  assert.equal(ps.env.ELECTRON_RUN_AS_NODE, undefined)
  const batch = interpreterFor('batch', { execPath: process.execPath, env, platform: 'win32' })
  assert.equal(batch.command, 'cmd.exe')
  assert.equal(batch.batchFile, true)
  assert.deepEqual(batch.args('C:\\tmp folder\\a.cmd'), [
    '/d',
    '/v:off',
    '/s',
    '/c',
    '""%NEWOJ_BATCH_FILE%""',
  ])
  const py = interpreterFor('python', { execPath: process.execPath, env, platform: 'win32' })
  assert.equal(py.command, 'python')
  assert.equal(py.env.PYTHONUNBUFFERED, '1')
  assert.throws(() => interpreterFor('ruby', { execPath: process.execPath, env, platform: 'win32' }))

  const dir = mkdtempSync(join(tmpdir(), 'newoj-script-'))
  try {
    const file = join(dir, 'hello.mjs')
    writeFileSync(file, prepareScript('node', 'console.log("out", 2 + 3)\nconsole.error("err")'))
    const program = interpreterFor('node', { execPath: process.execPath, env: process.env })
    const result = spawnSync(program.command, program.args(file), {
      env: program.env,
      encoding: 'utf8',
      windowsHide: true,
    })
    assert.equal(result.status, 0)
    assert.equal(result.stdout.trim(), 'out 5')
    assert.equal(result.stderr.trim(), 'err')
    const cjsFile = join(
      dir,
      'legacy.' + nodeScriptExtension('const fs = require("node:fs")\nconsole.log(fs.existsSync("."))')
    )
    writeFileSync(cjsFile, 'const fs = require("node:fs")\nconsole.log(fs.existsSync("."))')
    const cjs = spawnSync(program.command, program.args(cjsFile), {
      env: program.env,
      encoding: 'utf8',
      windowsHide: true,
    })
    assert.equal(cjs.status, 0)
    assert.equal(cjs.stdout.trim(), 'true')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
