import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { School } from './bridge/client.mjs'
import { spawn } from 'node:child_process'

const pages = process.argv.includes('--pages')
const port = pages ? 4318 : 4317
const host = '127.0.0.1:' + port,
  web = 'http://' + host
const origins = new Set([web, process.env.PAGES_ORIGIN].filter(Boolean))
const sessions = new Map()
const root = resolve('dist')
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
}
setInterval(() => {
  for (const [id, s] of sessions) if (Date.now() - s.seen > 3600000) sessions.delete(id)
}, 60000).unref()
http
  .createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    if (req.headers.host !== host) {
      res.writeHead(403).end()
      return
    }
    if (!req.url.startsWith('/api/')) {
      const path = resolve(root, '.' + (req.url === '/' ? '/index.html' : req.url.split('?')[0]))
      if (!path.startsWith(root + sep) || req.method !== 'GET') {
        res.writeHead(404).end()
        return
      }
      try {
        const file = await readFile(path)
        res.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream')
        res.end(file)
      } catch {
        res.writeHead(404).end()
      }
      return
    }
    const origin = req.headers.origin
    if (!origins.has(origin)) {
      res.writeHead(403).end()
      return
    }
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Methods', 'POST')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    res.setHeader('Access-Control-Allow-Private-Network', 'true')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end()
      return
    }
    if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') {
      res.writeHead(403).end()
      return
    }
    const action = req.url.slice(5)
    const token = req.headers.authorization?.slice(7)
    try {
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 300000) throw Error('代码过长。')
      }
      const params = JSON.parse(body)
      if (action === 'login') {
        const s = new School()
        const info = await s.login(params)
        const key = randomBytes(32).toString('hex')
        sessions.set(key, { s, seen: Date.now(), origin })
        res.end(JSON.stringify({ ...info, token: key }))
        return
      }
      const session = sessions.get(token)
      if (!session || session.origin !== origin) {
        res.writeHead(401).end(JSON.stringify({ error: '请重新登录 LBOJ。' }))
        return
      }
      session.seen = Date.now()
      if (action === 'logout') {
        sessions.delete(token)
        res.end('{}')
        return
      }
      res.end(JSON.stringify(await session.s.execute(action, params)))
    } catch (e) {
      if (e.status === 401) sessions.delete(token)
      res.writeHead(e.status || 400).end(
        JSON.stringify({
          error:
            e.name === 'TimeoutError' || e.message === 'fetch failed'
              ? '连接学校超时或失败。请稍后重试。'
              : e.message,
        })
      )
    }
  })
  .listen(port, '127.0.0.1', () => {
    console.log('NewOJ  ' + web + '/')
    if (process.platform === 'win32' && process.argv.includes('--open')) {
      spawn('explorer.exe', [pages ? 'https://lumina-2013.github.io/NewOJ/' : web + '/'], {
        windowsHide: true,
        stdio: 'ignore',
      }).unref()
    }
  })
