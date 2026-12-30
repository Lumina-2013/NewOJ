import { load } from 'cheerio'
import { base } from './parse.mjs'

export function loginPage(html) {
  if (!/login\.php|loginpage\.php|name=["']?password/i.test(html)) return false
  const $ = load(html)
  if ($('a[href*="logout.php"]').length) return false
  return (
    !!$('form[action*="login.php"] input[name="password"]').length ||
    /(?:location(?:\.href)?\s*=|location\.(?:replace|assign)\s*\()\s*['"](?:\.\/|\/)?loginpage\.php/i.test(
      html
    )
  )
}

// Map known messages only. Never forward raw school HTML, passwords, identifiers or tokens to a toast.
export function loginIssue(html) {
  const $ = load(html)
  const messages = [...String(html).matchAll(/(?:alert|notify)\s*\(\s*(['"])([^'"\n]{1,250})\1/gi)].map(
    (m) => m[2]
  )
  $('script,style,form').remove()
  const text = messages.join(' ') + ' ' + $('body').text().replace(/\s+/g, ' ').trim().slice(0, 600)
  if (/验证码|captcha|verification code/i.test(text)) return '学校要求验证码，请先在 LBOJ 完成验证后重试。'
  if (/csrf|令牌|表单已过期|session expired/i.test(text)) return '学校登录表单已过期，请重新点击登录。'
  if (/频繁|重试次数|稍后再试|too many|try again later/i.test(text)) return '学校暂时限制登录，请稍后再试。'
  if (/冻结|封禁|被禁用|disabled account|account locked/i.test(text))
    return '学校账号被限制登录，请联系学校管理员。'
  if (
    /(?:用户名|密码|账号|学号).{0,18}(?:有误|错误|不对|不正确|不存在)|(?:invalid|wrong|incorrect).{0,20}(?:password|user)|password.{0,12}(?:wrong|incorrect)/i.test(
      text
    )
  )
    return '学校拒绝了这组学号或密码，请核对后再试。'
  return ''
}
export function accountState(widget, user) {
  const $ = load(widget)
  const links = $('a[href]')
    .toArray()
    .map((el) => {
      try {
        return new URL($(el).attr('href'), base)
      } catch {
        return null
      }
    })
    .filter((url) => url?.origin === new URL(base).origin)
  const who = links.find((url) => url.pathname === '/userinfo.php')?.searchParams.get('user')
  if (who && who.toLowerCase() !== user.toLowerCase()) return 'different'
  if (who || links.some((url) => url.pathname === '/logout.php')) return 'signed'
  if (links.some((url) => url.pathname === '/loginpage.php') || loginPage(widget)) return 'guest'
  return 'unknown'
}
