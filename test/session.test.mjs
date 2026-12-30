import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { verifyMaxPassword } from '../src/maxMode.js'

// Exercise the same renderer session that the desktop app bundles. A tiny
// in-memory adapter records only fixture data. No browser profile is touched.
async function fixture() {
  const { outputFiles } = await build({
    entryPoints: ['src/session.js'],
    bundle: true,
    format: 'esm',
    write: false,
    external: ['./markdown'],
    define: { 'import.meta.env.VITE_BRIDGE_ORIGIN': 'undefined', 'process.env.NODE_ENV': '"production"' },
    banner: {
      js: `
      const store = new Map()
      const sessionStorage={getItem: k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}
      const localStorage=sessionStorage
      const location={hash:'#/'}
      const document={title:'',createElement:()=>({})}
      const window={newojDesktop:{api:(...args)=>backend(...args),loginWithSaved:()=>backend('saved','{}')}}
      let backend
      export function connect(adapter){backend=adapter;return store}
    `,
    },
  })
  const client = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
  )
  const calls = []
  let result = {}
  const store = client.connect(async (action, data) => {
    calls.push({ action, body: JSON.parse(data) })
    return result
  })
  const session = client.useSchool(() => {})
  return {
    session,
    store,
    calls,
    reply(response) {
      result = response
    },
  }
}

test('开发者选项空值、错值和超长输入不会开启 Max', async () => {
  for (const value of ['', 'not-the-key', 'x'.repeat(129)])
    assert.equal(await verifyMaxPassword(value), false)
})

test('Max 按账号记忆，手动及自动登录均恢复，学校请求只包含学号与密码', async () => {
  const { session, store, calls, reply } = await fixture()
  const fields = { user: ' student ', password: 'test-school', developer: 'test-private' }
  const ok = { ok: true, status: 200, data: { token: 'test-token', user: 'student', items: [], pages: 1 } }
  reply({ ok: false, status: 400, data: { error: '登录失败' } })
  await session.login(fields, true)
  assert.equal(session.maxMode.value, false)
  assert.equal(store.has('newoj-max-student'), false)
  reply(ok)
  await session.login(fields, true)
  assert.equal(session.maxMode.value, true)
  assert.deepEqual([...store.keys()].sort(), ['newoj-max-student', 'newoj-token', 'newoj-user'])
  assert.equal(store.get('newoj-max-student'), 'true')
  for (const { body } of calls) assert.deepEqual(body, { user: 'student', password: 'test-school' })
  await session.logout()
  assert.equal(session.maxMode.value, false)
  reply({ ...ok, data: { ...ok.data, user: 'another' } })
  await session.login({ ...fields, user: 'another' })
  assert.equal(session.maxMode.value, false)
  await session.logout()
  reply(ok)
  await session.restore()
  assert.equal(session.maxMode.value, true)
  await session.logout()
  await session.login(fields)
  assert.equal(session.maxMode.value, true)
  session.forgetMax()
  await session.logout()
  await session.login(fields)
  assert.equal(session.maxMode.value, false)
  await session.logout()
  await session.login(fields, true)
  reply({ ok: false, status: 401, data: { error: '过期' } })
  await assert.rejects(session.api('profile'), /过期/)
  assert.equal(session.maxMode.value, false)
  assert.equal(session.modal.value, 'login')
})
