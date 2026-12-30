import { background, origin, piece, surface } from './coastArt.js'
import { railPosition } from './coastPhysics.js'

// World-space bounds of the rail canvas. The locomotive is anchored at its front wheel.
const top = 214
const coach =
  'M227 293 Q227 290 231 289 L237 288 L239 286 L260 284 L266 284 L296 281 L302 282 L307 280 L321 277 L344 275 L352 273 L370 272 L381 269 L399 267 Q421 268 423 279 L424 312 L418 316 L405 318 L383 318 L374 316 L324 319 L311 319 L305 318 L299 319 L290 317 L276 317 L271 318 L236 320 L228 318 Z'
const clean = 'M117 313 L158 284 Q235 262 336 254 Q413 230 487 249 L478 324 L119 326Z'

// Cut the actual cottage, cypress, and flower beds out of each lighting plate.
// Repaint these *after* the train so the windows and headlights stay behind them.
const village =
  'M95 244 L113 245 L125 229 L129 230 L130 241 L133 245 L132 248 L135 252 L133 253 L136 262 L135 265 L137 274 L135 279 L136 284 L135 295 L143 298 L144 304 L142 307 L145 316 L141 320 L131 321 L120 326 L110 330 H95Z'
const flowers =
  'M433 345 L433 335 L447 332 L451 327 L458 326 L461 318 L466 317 L465 311 L470 314 L477 313 L480 308 L484 311 L487 301 L482 303 L475 297 L479 293 L482 295 L484 286 L490 284 L500 290 L495 296 L490 297 L490 310 L501 313 L533 300 L533 344Z'

// The hillside has to rise above the roof before the track leaves the frame.
// Use a stand of trees from the same painting, with a ragged sunlit edge and
// a soft join back into the distant hills at the far right.
function hillside(image) {
  const grove = surface(94, 102)
  const edge = new Path2D(
    'M2 92 L9 86 L8 82 L16 78 L13 73 L16 68 L12 67 L16 63 L12 61 Q10 55 15 52 L19 53 L19 48 L21 47 L20 43 L15 42 L17 39 L14 38 L18 33 L23 32 L25 28 L29 29 L32 21 L38 20 L40 15 L43 17 L48 12 L54 10 L57 12 L61 8 L69 12 L72 10 L79 14 L93 17 V102 H0 Z'
  )
  grove.clip(edge)
  grove.drawImage(image, origin.x + 155, origin.y + 241, 69, 69, 0, 0, 94, 102)
  grove.globalCompositeOperation = 'destination-in'
  const join = grove.createLinearGradient(65, 0, 94, 0)
  join.addColorStop(0, '#000')
  join.addColorStop(0.9, '#0000')
  grove.fillStyle = join
  grove.fillRect(0, 0, 94, 102)
  return (ctx) => ctx.drawImage(grove.canvas, 435, 232)
}

function railing(ctx, dark) {
  // The original train includes part of the handrail. Restore a fixed rail
  // over both the clean plate and the moving wheel layer.
  const y = (x) => 319.2 - (x - 116) * 0.017
  function line(x1, y1, x2, y2, color, width) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }
  const sun = dark ? '#ffe0a8d9' : '#fff4d9ea'
  const shadow = dark ? '#381f2ea1' : '#4a505f98'
  for (const dy of [0, 5.9]) {
    line(113, y(113) + dy + 1, 468, y(468) + dy + 1, shadow, 1.1)
    line(113, y(113) + dy, 468, y(468) + dy, sun, dy ? 0.84 : 1.35)
  }
  for (let x = 124; x < 468; x += 12 + x * 0.006) {
    line(x + 0.75, y(x), x + 0.75, 327, shadow, 1.5)
    line(x, y(x) - 0.8, x, 326, sun, 1.3)
  }
}

function foreground(canvas, image, dark) {
  const ctx = surface(canvas.width, canvas.height)
  ctx.translate(0, -top)
  railing(ctx, dark)
  piece(image, village, 95, 225, 53, 107)(ctx)
  const branches = hillside(image)
  const bloom = piece(image, flowers, 432, 280, 105, 66)
  const tree = piece(
    image,
    'M117 290L118 276L121 261L121 248L125 230L129 229L133 248L132 253L136 273L134 290Z',
    115,
    227,
    25,
    66
  )
  const crown = new Path2D('M118 277 L120 256 L124 229 H131 L135 257 L137 277Z')
  function rotate(target, sprite, x, y, angle) {
    target.save()
    target.translate(x, y)
    target.rotate(angle)
    target.translate(-x, -y)
    sprite(target)
    target.restore()
  }
  return (target, near, far) => {
    target.drawImage(ctx.canvas, 0, top)
    if (far) {
      // Repaint the sliver of foliage behind the moving treetop. Leave the
      // house facade, viaduct, and lower trunk on the stationary layer.
      target.save()
      target.globalAlpha = Math.min(1, Math.abs(far) * 80)
      target.clip(crown)
      target.drawImage(image, origin.x + 143, origin.y + 229, 21, 49, 117, 229, 21, 49)
      target.restore()
      rotate(target, tree, 127, 289, far)
    }
    rotate(target, branches, 474, 330, near)
    rotate(target, bloom, 473, 341, near * 0.68)
  }
}

function rollingStock(image, dark) {
  const stock = surface(230, 80)
  stock.translate(-215, -252)
  stock.fillStyle = dark ? '#141522' : '#38333b'
  stock.fill(new Path2D('M232 316 L420 310 L418 319 L235 322 Z'))
  for (const x of [239, 248, 283, 292, 314, 324, 370, 381, 404, 415]) {
    const y = 320 - (x - 240) * 0.013
    stock.beginPath()
    stock.arc(x, y, 3.6, 0, Math.PI * 2)
    stock.fill()
  }
  piece(image, coach, 218, 255, 218, 74)(stock)
  if (dark) {
    const light = stock.createRadialGradient(418, 304, 1, 418, 304, 18)
    light.addColorStop(0, '#fffdd8dd')
    light.addColorStop(0.18, '#ffbc6ab0')
    light.addColorStop(1, '#f8902e00')
    stock.fillStyle = light
    stock.fillRect(400, 286, 36, 36)
  }
  return stock.canvas
}

export function createRail(canvas, image, hills, dark) {
  const ctx = canvas.getContext('2d')
  ctx.translate(0, -top)
  const landscape = background(hills, clean, 0, top, canvas, 5)
  const front = foreground(canvas, image, dark)
  const train = rollingStock(image, dark)

  // Both ends are inside opaque foreground foliage. No visible edge of the
  // locomotive is cut off in open air, including during the wrap-around.
  const span = new Path2D()
  span.rect(111, 247, 382, 79)
  const shade = ctx.createLinearGradient(118, 0, 492, 0)
  shade.addColorStop(0, '#0e284bc4')
  shade.addColorStop(0.12, '#17314800')
  shade.addColorStop(0.8, '#17314800')
  shade.addColorStop(1, '#0d263de0')
  return function draw(q, near = 0, far = 0) {
    ctx.clearRect(0, top, canvas.width, canvas.height)
    const { x, y, scale } = railPosition(q)
    ctx.save()
    ctx.clip(span)
    ctx.drawImage(
      train,
      x - (423 - 215) * scale,
      y - (321 - 252) * scale,
      train.width * scale,
      train.height * scale
    )
    ctx.globalCompositeOperation = 'source-atop'
    ctx.fillStyle = shade
    ctx.fillRect(110, 245, 390, 86)
    ctx.restore()
    ctx.globalCompositeOperation = 'destination-over'
    landscape(ctx)
    ctx.globalCompositeOperation = 'source-over'
    front(ctx, near, far)
  }
}
