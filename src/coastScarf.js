import { hem } from './coastPhysics.js'

// Large blocks of colour and a fine sunlit edge match the cel-shaded collar.
// The shorter, nearer tail turns away from the light at a different point.
const day = {
  edge: '#821923',
  base: '#ed3926',
  light: '#ff5633',
  rim: '#ffb36f',
  turn: '#b02120',
  shade: '#8d1820',
  deep: '#651522',
  thread: '#ff9152',
}
const night = {
  edge: '#51152b',
  base: '#ca2630',
  light: '#f5473e',
  rim: '#ff9080',
  turn: '#941829',
  shade: '#661127',
  deep: '#3b1023',
  thread: '#fb7770',
}
const resolution = 72
function ribbon(ctx, phase, wind, short, ink) {
  const path = []
  for (let i = 0; i <= resolution; i++) path.push(hem(i / resolution, phase, wind, short))
  const end = path.at(-1)
  const fabric = new Path2D()
  for (const p of path) fabric.lineTo(p.x, p.y - p.width)

  // An uneven, wind-swept fringe. Use fixed lengths so there is no per-frame jitter.
  const lengths = short ? [5, 0, 8, 1, 9, 1, 6, 1, 11, 3, 6] : [2, 7, 1, 10, 1, 5, 1, 9, 0, 8, 2, 15, 1, 7, 2]
  for (let i = 0; i < lengths.length; i++) {
    const v = i / (lengths.length - 1)
    const edge = end.x + (short ? 7 : 13) * (v * 2 - 1) * (short ? 1 : -1) - Math.sin(Math.PI * v) * 7
    fabric.lineTo(edge - lengths[i], end.y + end.width * (2 * v - 1) + wind * Math.sin(phase * 2 + i * 1.7))
  }
  for (let i = path.length - 2; i >= 0; i--) fabric.lineTo(path[i].x, path[i].y + path[i].width)
  fabric.closePath()
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.strokeStyle = ink.edge
  ctx.lineWidth = 1.25
  ctx.stroke(fabric)
  ctx.fillStyle = short ? ink.turn : ink.base
  ctx.fill(fabric)
  ctx.clip(fabric)

  // Draw between two curves in fabric coordinates (u, v). Each curve follows
  // the moving hem, so both the cast shadows and highlights bend with it.
  function layer(color, from, to, upper, lower) {
    const first = Math.round(from * resolution),
      last = Math.round(to * resolution)
    const line = (i, offset) => {
      const p = path[i]
      const t = (i - first) / (last - first)
      ctx.lineTo(p.x, p.y + offset(t, p.fold) * p.width)
    }
    ctx.beginPath()
    for (let i = first; i <= last; i++) line(i, upper)
    for (let i = last; i >= first; i--) line(i, lower)
    ctx.fillStyle = color
    ctx.fill()
  }
  const above = () => -1.15,
    below = () => 1.15
  const bow = (t) => 4 * t * (1 - t)
  // A wide lit plane turns into a single crimson reverse face at the tip.
  const turn = short ? 0.55 : 0.68
  layer(ink.light, short ? 0.03 : 0.08, 1, above, (t, k) => 0.68 + 0.36 * Math.sin(t * 7 - 0.8) + 0.24 * k)
  layer(ink.turn, 0, short ? 0.48 : 0.32, (t, k) => -1.2 + 2.4 * t - 0.38 * bow(t) + 0.17 * k, below)
  layer(ink.shade, 0, short ? 0.33 : 0.24, (t, k) => -0.73 + 1.85 * t + 0.26 * bow(t) + 0.21 * k, below)
  layer(ink.shade, turn, 1, (t, k) => 0.95 - 2.8 * t - 0.45 * bow(t) + 0.33 * k, below)
  layer(ink.turn, turn + 0.07, 1, (t, k) => 0.75 - 2.55 * t - 0.23 * bow(t) + 0.4 * k, below)
  layer(ink.deep + 'a8', turn - 0.07, 1, (t, k) => 1.05 - 0.86 * bow(t) + 0.28 * k, below)
  layer(ink.deep + '73', 0, 0.16, above, (t) => 0.9 - 2.15 * t)
  layer(ink.rim, short ? 0.07 : 0.12, turn + 0.11, above, (t, k) => -1.04 + (0.21 + 0.09 * k) * bow(t))
  layer(ink.rim + 'd9', 0.01, 0.34, above, (t) => -1 + 0.13 * bow(t))
  layer(ink.rim + 'be', turn + 0.03, 1, above, (t) => -0.98 + 0.09 * bow(t))
  // Small, tapered brush marks gather around the turns in the cloth.
  function brush(color, from, to, start, finish, width) {
    const stroke = (t, k) => start + (finish - start) * t + 0.16 * k
    layer(color, from, to, stroke, (t, k) => stroke(t, k) + bow(t) * width)
  }
  brush(ink.deep + '7a', 0, 0.26, 0.03, 0.71, 0.28)
  brush(ink.deep + '54', 0.03, 0.14, 0.05, 0.26, 0.12)
  brush(ink.thread + 'cc', 0.17, 0.39, -0.67, -0.16, 0.12)
  brush(ink.thread + '77', 0.27, 0.48, -0.54, 0.24, 0.24)
  brush(ink.rim + '91', 0.31, 0.39, -0.67, -0.35, 0.1)
  brush(ink.base + 'b2', 0.38, 0.64, 0.55, -0.4, 0.32)
  brush(ink.thread + 'bf', 0.47, 0.68, -0.82, -0.42, 0.11)
  brush(ink.rim + '9c', 0.53, 0.61, -0.72, -0.5, 0.12)
  brush(ink.thread + '75', 0.56, 0.73, -0.4, -0.79, 0.16)
  brush(ink.deep + '76', turn, 0.93, 0.9, -0.34, 0.18)
  brush(ink.deep + '52', 0.84, 0.99, 0.55, 0.12, 0.14)
  brush(ink.rim + '7d', 0.92, 1, -0.8, -0.96, 0.14)
  ctx.restore()
}
export function drawScarf(ctx, phase, wind, dark) {
  const colors = dark ? night : day
  ribbon(ctx, phase, wind, false, colors)
  ribbon(ctx, phase, wind, true, colors)
}
