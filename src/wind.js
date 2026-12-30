import { clamp } from './sceneGeometry'

// Record a short, time-based spline instead of placing a sprite on every pointer event.
export function wind(ctx, mountain) {
  const points = []
  let goal = null,
    head = null,
    idle = 1,
    now = 0
  const tau = 2 * Math.PI
  function follow(x, y) {
    if (!head || idle > 0.34 || Math.hypot(head.x - x, head.y - y) > 260) {
      head = { x, y }
      points.length = 0
    }
    goal = { x, y }
    idle = 0
  }
  function clear() {
    points.length = 0
    head = goal = null
    idle = 1
  }
  function draw(dt, night) {
    now += dt
    idle += dt
    if (goal && idle < 0.2) {
      const ease = 1 - Math.exp(-dt * 22)
      head.x += (goal.x - head.x) * ease
      head.y += (goal.y - head.y) * ease
      const prev = points.at(-1)
      if (!prev || Math.hypot(head.x - prev.x, head.y - prev.y) > 0.68) points.push({ ...head, t: now })
    }
    while (points.length && (points.length > 56 || now - points[0].t > 0.55)) points.shift()
    if (points.length < 2) return
    const first = points[0],
      last = points.at(-1)
    const live = clamp(1 - (now - last.t) / 0.32, 0, 1)
    if (!live) return
    const reach = Math.hypot(last.x - first.x, last.y - first.y)
    const alpha = live * Math.min(1, reach / 32 + 0.15)
    const tone = night ? '99,238,255' : mountain ? '255,203,100' : '61,226,244'
    const color = night ? '#92fff5' : mountain ? '#ffdf83' : '#a0ffff'
    const gradient = ctx.createLinearGradient(first.x, first.y, last.x + 0.001, last.y + 0.001)
    gradient.addColorStop(0, 'rgba(' + tone + ',0)')
    gradient.addColorStop(0.32, 'rgba(' + tone + ',.55)')
    gradient.addColorStop(0.87, '#fffef2')
    gradient.addColorStop(1, '#ffffff96')
    ctx.save()
    ctx.lineJoin = ctx.lineCap = 'round'
    const stroke = (r, opacity, width, strokeStyle) => {
      ctx.beginPath()
      let prev
      for (let i = 0; i < points.length; i++) {
        const p = points[i],
          lag = now - p.t,
          k = i / (points.length - 1)
        const x = p.x + lag * (mountain ? 15 : -12)
        const y = p.y - lag * 26 + r * Math.sin(k * Math.PI) * Math.cos(k * 5.2 - now * 3.2)
        if (prev) ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + x) / 2, (prev.y + y) / 2)
        else ctx.moveTo(x, y)
        prev = { x, y }
      }
      ctx.lineTo(prev.x, prev.y)
      ctx.globalAlpha = alpha * opacity
      ctx.lineWidth = width
      ctx.strokeStyle = strokeStyle
      ctx.stroke()
    }
    stroke(0, 0.13, 7, gradient)
    stroke(0, 0.94, 1.65, gradient)
    stroke(10, 0.66, 0.92, gradient)
    ctx.globalAlpha = alpha * 0.84
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(last.x, last.y, 1.8, 0, tau)
    ctx.fill()
    ctx.restore()
  }
  return {
    follow,
    release() {
      goal = null
    },
    draw,
    clear,
    get active() {
      return points.length > 0 || idle < 0.35
    },
  }
}
