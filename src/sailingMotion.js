import { spring } from './sceneGeometry'

const { sin, cos, PI } = Math
// Coordinates are in the 2172 x 724 panorama. Keep the boat, holes between
// sails and the original rigging together, independent of the sky and gulls.
const silhouette =
  'M1298 433L1310 435Q1405 334 1532 245L1555 226L1572 174L1578 176L1567 211L1599 207Q1650 273 1660 446L1675 448L1673 456L1650 458L1631 492L1644 499L1637 517Q1530 551 1351 507L1343 482Z'
const flag =
  'M1567 188Q1586 190 1615 197Q1652 178 1682 194L1694 205Q1731 187 1768 210L1767 219Q1744 200 1718 213Q1694 225 1659 205Q1630 217 1601 210L1562 210Z'

// Only a small strip behind each moving edge is ever exposed. Cache the
// continuation of the horizon and waterline once, never sample pixels per frame.
function prepare(image) {
  const boat = new Path2D(silhouette)
  const background = document.createElement('canvas')
  background.width = 780
  background.height = 490
  const g = background.getContext('2d')
  g.translate(-1080, -96)
  const hidden = new Path2D(silhouette)
  hidden.addPath(new Path2D(flag))
  g.lineJoin = 'round'
  g.filter = 'blur(3px)'
  g.lineWidth = 16
  g.stroke(hidden)
  g.filter = 'none'
  g.fill(hidden)
  g.lineWidth = 4
  g.stroke(hidden)
  g.globalCompositeOperation = 'source-in'
  // Extend nearby horizontal strips without copying birds or the lighthouse.
  const backdrop = document.createElement('canvas')
  backdrop.width = 780
  backdrop.height = 490
  const sky = backdrop.getContext('2d')
  sky.translate(-1080, -96)
  // Reflected edge samples keep the coastal ridge and horizon in register.
  sky.drawImage(image, 1180, 254, 119, 216, 1270, 254, 280, 216)
  sky.save()
  sky.scale(-1, 1)
  sky.drawImage(image, 1678, 221, 103, 249, -1678, 221, 202, 249)
  sky.drawImage(image, 1664, 470, 204, 88, -1664, 470, 386, 88)
  sky.restore()
  sky.drawImage(image, 1490, 98, 300, 75, 1490, 131, 300, 96)
  g.drawImage(backdrop, 1080, 96)
  // The pennant is drawn anew so the cloth can flex along its full length.
  const hull = document.createElement('canvas')
  hull.width = 400
  hull.height = 380
  const h = hull.getContext('2d')
  h.translate(-1290, -166)
  h.clip(boat)
  h.drawImage(image, 0, 0)
  h.globalCompositeOperation = 'destination-out'
  h.fill(new Path2D('M1572 190L1593 190L1593 208L1567 208Z'))
  // Open sky beneath the foresail and between the two jibs.
  h.fill(
    new Path2D(
      'M1327 435Q1381 417 1439 421L1408 453Z M1446 409Q1456 346 1528 257L1471 346Z M1591 455L1642 455L1617 493L1593 486Z'
    )
  )
  h.globalCompositeOperation = 'source-over'
  h.lineWidth = 1.5
  h.strokeStyle = '#3922258c'
  h.stroke(new Path2D('M1316 440L1557 225M1557 225L1409 454M1620 499L1649 451'))
  return { background, hull }
}

function pennant(ctx, t, power, night) {
  const sample = (u, side) => {
    const phase = 12 * u - t
    const bend = (7 + power * 6) * sin(phase) + 5 * sin(phase * 0.62 + 1.1)
    return [
      1570 + (188 + power * 18) * u,
      199 + u * (8 - power * 15) + bend * Math.min(1, u * 3) + side * (1 - u) * (8 + sin(phase)),
    ]
  }
  const fabric = ctx.createLinearGradient(1570, 0, 1770, 0)
  for (let i = 0; i <= 24; i++) {
    const shade = cos(i / 2 - t)
    fabric.addColorStop(i / 24, 'hsl(5,91%,' + ((night ? 42 : 55) + shade * 10) + '%)')
  }
  ctx.beginPath()
  for (let i = 0; i <= 36; i++) ctx.lineTo(...sample(i / 36, -1))
  for (let i = 36; i >= 0; i--) ctx.lineTo(...sample(i / 36, 1))
  ctx.fillStyle = fabric
  ctx.fill()
  ctx.strokeStyle = night ? '#ffb68165' : '#ffddb1ac'
  ctx.lineWidth = 0.9
  ctx.stroke()
}

// Parabolic droplets and narrow foam trails follow the moving water contact.
function wake(ctx, phase, power, night) {
  ctx.fillStyle = night ? '#c3eaff' : '#fff'
  for (let i = 0; i < 80; i++) {
    const a = (phase * (0.85 + (i % 7) * 0.07) + i * 0.618) % 1
    const bow = i < 54
    const height = (bow ? 1 : 0.36) * (8 + (24 * (i % 13)) / 13) * (1 + power * 1.4)
    const x = bow ? 1355 + (sin(i * 37) * 60 + power * 25) * a : 1610 + (90 + power * 96) * a
    const y = (bow ? 508 : 515) + 12 * sin(i * 9) + a * 20 - height * 4 * a * (1 - a)
    const size = 1.3 + (i % 5) * 0.55
    ctx.globalAlpha = sin(a * PI) * (0.7 + power * 0.3)
    ctx.beginPath()
    ctx.ellipse(x, y, bow ? size : 3 * size, bow ? size * 0.84 : size * 0.57, 0, 0, 2 * PI)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

export function sailingMotion(plate) {
  const layers = new Map()
  const holds = new Set()
  let surfaces
  let gust = 0,
    power = 0,
    velocity = 0,
    phase = 0,
    time = 0
  function step(dt) {
    const breeze = holds.size ? 0.67 : 0
    gust = Math.max(0, gust - dt)
    const push = Math.max(breeze, Math.min(1, gust / 1.4))
    ;[power, velocity] = spring(power, velocity, push, dt, 34, 10)
    phase += dt * (1 + power * 0.92)
    time += dt
    const swell = sin(time * 2.15)
    const x = 4 * sin(time * 1.17) - power * 56
    const y = 5 * swell + power * 3 * sin(phase * 3)
    if (!surfaces?.length) surfaces = plate.querySelectorAll('.sail-layer')
    for (const canvas of surfaces) {
      const image = canvas.previousElementSibling
      if (!image?.complete || !image.naturalWidth) continue
      const night = canvas.parentElement.classList.contains('moonlit')
      if (!layers.has(canvas)) layers.set(canvas, prepare(image))
      const { background, hull } = layers.get(canvas)
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, 780, 490)
      ctx.drawImage(background, 0, 0)
      ctx.save()
      ctx.translate(-1080 + x, -96 + y)
      ctx.save()
      ctx.translate(1495, 500)
      ctx.rotate(0.019 * cos(time * 2.15) + 0.044 * power)
      ctx.translate(-1495, -500)
      ctx.drawImage(hull, 1290, 166)
      pennant(ctx, phase * 5.8, power, night)
      ctx.restore()
      wake(ctx, phase * 1.23, power, night)
      ctx.restore()
    }
  }
  function stop() {
    for (const canvas of layers.keys()) canvas.getContext('2d').clearRect(0, 0, 780, 490)
    holds.clear()
    power = velocity = gust = 0
  }
  return {
    step,
    stop,
    hold(_, kind, on) {
      if (on) holds.add(kind)
      else holds.delete(kind)
    },
    pulse() {
      gust = 2.7
    },
    get active() {
      return power > 0.01 || gust > 0 || holds.size > 0
    },
    destroy() {
      stop()
      layers.clear()
    },
  }
}
