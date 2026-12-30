import { clamp } from './sceneGeometry.js'

// A single tapered stroke. Bound both age and travel so fast mouse motion
// can't cut across the illustration or leave a tangle of intersecting trails.
const maxLength = 112
const lifetime = 0.255
const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y)
export function wind(ctx, mountain) {
  let head,
    goal,
    idle = 1,
    time = 0
  const path = []
  function clear() {
    path.length = 0
    head = goal = null
    idle = 1
  }
  function follow(x, y) {
    if (!head || idle > lifetime || distance(head, { x, y }) > 215) {
      path.length = 0
      head = { x, y }
    }
    goal = { x, y }
    idle = 0
  }
  function draw(dt, night) {
    time += dt
    idle += dt
    if (goal && idle < 0.14) {
      const catchUp = 1 - Math.exp(-dt * 32)
      head.x += (goal.x - head.x) * catchUp
      head.y += (goal.y - head.y) * catchUp
      const last = path.at(-1)
      if (!last || distance(last, head) > 0.65) path.push({ ...head, t: time })
    }
    while (path.length && (path.length > 36 || time - path[0].t > lifetime)) path.shift()
    if (path.length < 2) return
    let length = 0
    path.at(-1).back = 0
    for (let i = path.length - 2; i >= 0; i--) {
      const p = path[i],
        next = path[i + 1]
      const step = distance(p, next)
      if (step + length > maxLength) {
        const part = (maxLength - length) / step
        p.x = next.x + (p.x - next.x) * part
        p.y = next.y + (p.y - next.y) * part
        p.back = length = maxLength
        path.splice(0, i)
        break
      }
      length += step
      p.back = length
    }
    const alpha = clamp(length / 26, 0, 1) * clamp((lifetime - idle) / 0.16, 0, 1)
    if (alpha < 0.01) return
    const first = path[0],
      tip = path.at(-1)
    const tint = night ? '#96efff' : mountain ? '#ffdd9e' : '#9eeaff'
    const fill = ctx.createLinearGradient(first.x, first.y, tip.x + 0.001, tip.y + 0.001)
    fill.addColorStop(0, tint + '00')
    fill.addColorStop(0.54, tint + 'b5')
    fill.addColorStop(1, '#fffffff5')
    // Build the two edges from the local normal, smoothing the centreline
    // before calculating its thickness. Draw them together as one curved nib.
    const edges = []
    for (let i = 0; i < path.length; i++) {
      const p = path[i],
        before = path[i - 1] || p,
        after = path[i + 1] || p
      const k = 1 - p.back / length
      const r = (0.12 + 1.17 * k) * clamp((lifetime - time + p.t) / 0.09, 0, 1)
      const scale = r / Math.max(1, distance(before, after))
      const x = i && i < path.length - 1 ? (before.x + 2 * p.x + after.x) * 0.25 : p.x
      const y = i && i < path.length - 1 ? (before.y + 2 * p.y + after.y) * 0.25 : p.y
      const nx = (before.y - after.y) * scale,
        ny = (after.x - before.x) * scale
      edges.push({ x: x + nx, y: y + ny })
      edges.unshift({ x: x - nx, y: y - ny })
    }
    ctx.save()
    ctx.globalAlpha = alpha * 0.94
    ctx.beginPath()
    ctx.moveTo(tip.x, tip.y)
    for (let i = 0; i < edges.length; i++) {
      const p = edges[i],
        q = edges[i + 1] || tip
      ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) * 0.5, (p.y + q.y) * 0.5)
    }
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.shadowColor = tint
    ctx.shadowBlur = 5
    ctx.fill()
    ctx.beginPath()
    ctx.arc(tip.x, tip.y, 1.65, 0, 2 * Math.PI)
    ctx.fillStyle = '#ffffff'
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
      return !!path.length || idle < 0.3
    },
  }
}
