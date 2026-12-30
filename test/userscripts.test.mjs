import test from 'node:test'
import assert from 'node:assert/strict'
import { isUserscript, parseUserscript, userscriptUrls } from '../electron/userscripts.mjs'

const sample = `// ==UserScript==
// @name         Demo Helper
// @name:zh-CN  演示脚本
// @namespace    https://example.com/
// @version      1.2.3
// @match        *://github.com/*
// @match        https://*.example.org/path/*
// @exclude      https://example.org/path/private/*
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-end
// ==/UserScript==
console.log('hello')
`

test('识别并解析篡改猴用户脚本头', () => {
  assert.equal(isUserscript(sample), true)
  assert.equal(isUserscript('console.log(1)'), false)
  const meta = parseUserscript(sample)
  assert.equal(meta.name, 'Demo Helper')
  assert.equal(meta.version, '1.2.3')
  assert.equal(meta.runAt, 'document-end')
  assert.deepEqual(meta.matches, ['*://github.com/*', 'https://*.example.org/path/*'])
  assert.deepEqual(meta.excludes, ['https://example.org/path/private/*'])
  assert.deepEqual(meta.grants, ['GM_getValue', 'GM_setValue'])
})

test('把 @match 转换为后台页面地址并应用 @exclude', () => {
  const meta = parseUserscript(sample)
  assert.deepEqual(userscriptUrls(meta), ['https://github.com/', 'https://example.org/path/'])
  const excluded = parseUserscript(
    '// ==UserScript==\n// @match        *://github.com/*\n// @exclude      https://github.com/\n// ==/UserScript==\n'
  )
  assert.deepEqual(userscriptUrls(excluded), [])
  assert.deepEqual(userscriptUrls({ matches: ['*://*/*'], includes: [], excludes: [] }), [])
  assert.deepEqual(userscriptUrls({ matches: [], includes: ['https://a.test/x/*'], excludes: [] }), [
    'https://a.test/x/',
  ])
})

test('桌面示例脚本可被识别并生成 github 后台页面', async () => {
  const { readFile } = await import('node:fs/promises')
  let code
  try {
    code = await readFile('C:/Users/admin/Desktop/Github Enhancement - High Speed Download-2.6.41.js', 'utf8')
  } catch {
    return // example file is only on the author's machine
  }
  assert.equal(isUserscript(code), true)
  const meta = parseUserscript(code)
  assert.equal(meta.name, 'Github Enhancement - High Speed Download')
  const urls = userscriptUrls(meta)
  assert.ok(urls.includes('https://github.com/'))
  assert.ok(meta.grants.includes('GM_getValue'))
})
