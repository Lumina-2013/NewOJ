import { net, session } from 'electron'
import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import { base } from '../bridge/parse.mjs'

// Each logged-in account uses its own in-memory Chromium cookie store. No guest-page
// cache, partition shared with the UI, or renderer access to school cookies.
const available = []
export function schoolNetwork() {
  const partition = available.pop() || session.fromPartition('newoj-school-' + randomUUID(), { cache: false })
  const running = new Set()
  let closed = false
  async function close() {
    if (closed) return
    closed = true
    for (const request of running) request.abort()
    try {
      await partition.clearStorageData()
      if (available.length < 4) available.push(partition)
    } catch {}
  }
  function send(url, { headers, method, body, signal }) {
    return new Promise((resolve, reject) => {
      if (closed) throw Error('学校会话已关闭。')
      signal.throwIfAborted()
      const form = body?.toString()
      const request = net.request({
        url: url.href,
        session: partition,
        method,
        credentials: 'include',
        redirect: 'manual',
        headers:
          form !== undefined ? { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' } : headers,
      })
      let current = url.href,
        redirects = 0
      const fail = (error) => {
        reject(error)
        request.abort()
      }
      const abort = () => fail(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
      running.add(request)
      request.once('close', () => {
        running.delete(request)
        signal.removeEventListener('abort', abort)
      })
      request.once('abort', () => reject(Error('学校请求已取消。')))
      request.on('error', () => reject(Error('连接学校失败，请检查网络后重试。')))
      request.on('redirect', (status, nextMethod, location) => {
        try {
          const target = new URL(location, current)
          if (
            target.origin !== new URL(base).origin ||
            target.username ||
            target.password ||
            ++redirects > 5 ||
            nextMethod !== 'GET'
          )
            throw Error()
          current = target.href
          request.followRedirect()
        } catch {
          fail(Error('学校返回了异常的跳转地址。'))
        }
      })
      request.on('response', (incoming) => {
        try {
          if (incoming.statusCode < 200) throw Error('学校响应异常。')
          const headers = new Headers()
          for (const [name, values] of Object.entries(incoming.headers))
            if (name !== 'set-cookie') for (const value of [].concat(values)) headers.append(name, value)
          const empty = [204, 205, 304].includes(incoming.statusCode)
          if (empty) incoming.resume()
          const response = new Response(empty ? null : Readable.toWeb(incoming), {
            status: incoming.statusCode,
            headers,
          })
          resolve({ response, finalUrl: current })
        } catch (e) {
          fail(e)
        }
      })
      if (form !== undefined) request.write(form)
      request.end()
    })
  }
  return { send, close }
}
