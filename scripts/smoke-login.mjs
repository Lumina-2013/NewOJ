import { build } from 'esbuild'
import { createServer } from 'node:http'
import { readFile, mkdir, mkdtemp } from 'node:fs/promises'
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const root = resolve(import.meta.dirname, '..')
const electron = createRequire(import.meta.url)('electron')
await mkdir(resolve(root, '.qa'), { recursive: true })
const work = await mkdtemp(resolve(root, '.qa/login-'))
const name = 'fixture',
  password = '测试 password'
let submitted = 0
const server = createServer(async (req, res) => {
  try {
    const url = req.url,
      session = req.headers.cookie || ''
    if (url === '/loginpage.php') {
      assert.equal(session, '')
      res.setHeader('Set-Cookie', 'sid=first; Path=/; HttpOnly')
      res.end('<form action="login.php" onsubmit="return jsMd5()"><input name="password"></form>')
    } else if (url === '/csrf.php') {
      assert.match(session, /sid=first/)
      assert.equal(req.headers['x-requested-with'], 'XMLHttpRequest')
      res.end('<input type="hidden" name="csrf" value="token">')
    } else if (url === '/login.php') {
      assert.match(session, /sid=first/)
      assert.equal(req.method, 'POST')
      assert.equal(req.headers.origin, site.slice(0, -1))
      assert.equal(req.headers.referer, site + 'loginpage.php')
      let text = ''
      for await (const chunk of req) text += chunk
      const form = new URLSearchParams(text)
      assert.equal(form.get('csrf'), 'token')
      assert.equal(form.get('user_id'), name)
      assert.equal(form.get('password'), createHash('md5').update(password).digest('hex'))
      submitted++
      res.writeHead(302, { 'Set-Cookie': 'sid=rotated; Path=/; HttpOnly', Location: 'index.php' })
      res.end()
    } else {
      assert.match(session, /sid=rotated/)
      if (url === '/template/syzoj/login_user_id.php')
        res.end('<a href="userinfo.php?user=fixture">我的信息</a><a href="logout.php">退出</a>')
      else if (url === '/contest.php')
        res.end('<table><tr><td>29</td><td><a href="contest.php?cid=29">练习</a></td></tr></table>')
      else if (url === '/index.php') res.end('ok')
      else throw Error('Unexpected request')
    }
  } catch (e) {
    console.error(e.message)
    res.writeHead(400)
    res.end()
    process.exitCode = 1
  }
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const site = 'http://127.0.0.1:' + server.address().port + '/'
try {
  const outfile = resolve(work, 'login.cjs')
  await build({
    stdin: {
      contents: `
     import {app} from 'electron'
     import {schoolNetwork} from './electron/school-network.mjs'
     import {School} from './bridge/client.mjs'
     app.setPath('userData',__dirname)
     app.whenReady().then(async()=>{
       try{
         for(let i=0;i<2;i++){
           const s=new School(schoolNetwork())
           const r=await s.login({user:${JSON.stringify(name)},password:${JSON.stringify(password)}})
           if(r.user!=='fixture'||r.items[0]?.cid!=='29')throw Error('account or contest mismatch')
           await s.close()
         }
         app.exit(0)
       }catch(e){console.error(e.stack);app.exit(1)}
     })
   `,
      resolveDir: root,
    },
    outfile,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['electron'],
    plugins: [
      {
        name: 'fixture',
        setup(b) {
          b.onLoad({ filter: /[\\/]bridge[\\/]parse\.mjs$/ }, async ({ path }) => {
            const text = await readFile(path, 'utf8')
            const contents = text.replace('http://lboj.com.cn/', site)
            if (contents === text || contents.includes('lboj.com.cn/'))
              throw Error('test host replacement failed')
            return { contents, loader: 'js' }
          })
        },
      },
    ],
  })
  const code = await new Promise((done, reject) => {
    const child = spawn(electron, [outfile], { stdio: 'inherit', timeout: 30000 })
    child.once('error', reject)
    child.once('exit', done)
  })
  assert.equal(code, 0)
  assert.equal(submitted, 2)
  console.log(
    'Electron local login: POST, redirect, cookie rotation, account, contest sync and isolation passed'
  )
} finally {
  server.close()
}
