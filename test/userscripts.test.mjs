import test from 'node:test'
import assert from 'node:assert/strict'
import { isUserscript, parseUserscript, matchesPage, userscriptUrls } from '../electron/userscripts.mjs'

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

test('可选用户脚本样例能识别目标网站和存储权限', { skip: !process.env.NEWOJ_GITHUB_SCRIPT }, async () => {
  const { readFile } = await import('node:fs/promises')
  const code = await readFile(process.env.NEWOJ_GITHUB_SCRIPT, 'utf8')
  assert.ok(isUserscript(code))
  const meta = parseUserscript(code)
  assert.ok(userscriptUrls(meta).includes('https://github.com/'))
  assert.ok(meta.grants.includes('GM_getValue'))
})

test('用户脚本只在目标域和路径注入，重定向后再次核对', () => {
  const meta = parseUserscript(
    '// ==UserScript==\n// @match *://github.com/*\n// @exclude https://github.com/private/*\n// ==/UserScript=='
  )
  assert.ok(matchesPage(meta, 'https://github.com/org/project/releases?x=2#tag'))
  for (const url of [
    'https://github.com.evil.test/',
    'https://github.com@other.test/',
    'https://github.com/private/x',
    'file:///tmp/test',
    'about:blank',
  ])
    assert.ok(!matchesPage(meta, url))
})
