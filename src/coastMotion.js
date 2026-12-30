import { background, piece } from './coastArt.js'
import { createRail } from './coastRail.js'
import { drawScarf } from './coastScarf.js'
import { glide, advanceRail, trainBreeze, catPose, WIND_PERIOD } from './coastPhysics.js'

// The two lighting plates share the same local coordinate system and the same clock.
// The rails and the scarf have independent drawing surfaces so idle pixels stay cached.
const tau = Math.PI * 2
const head =
  'M517 149 Q510 133 523 122 Q525 101 545 87 Q540 54 547 44 Q555 49 582 76 L596 77 Q619 46 627 46 Q640 58 638 101 L646 135 L641 133 L645 144 L638 140 L640 149 L631 157 L639 173 L561 191 L552 178 Q523 165 517 149Z'
const body =
  'M546 204 L555 186 Q585 171 637 175 Q638 199 670 226 L690 250 Q706 271 720 309 Q731 340 716 371 Q704 403 627 394 L555 373 Q539 347 545 314 L555 286 L541 229Z'
const collar =
  'M541 224 Q535 218 546 205 Q533 197 552 185 Q582 166 627 167 L637 170 Q660 159 660 186 L652 204 634 197 Q581 201 541 224Z'
const tail =
  'M507 393 Q512 359 542 352 Q573 347 610 359 Q644 367 660 355 Q650 390 603 396 L556 397 Q515 406 507 393Z'
// Fine seed tufts and a wind streak track the same prevailing breeze as the cloth.
// They cross the edge of the scene while transparent, including at the phase wrap.
function seaBreeze(ctx, t, f, dark) {
  if (f < 0.015) return
  ctx.save()
  for (let i = 0; i < 10; i++) {
    const v = ((t / tau) * (2 + (i % 2)) + i * 0.61803398875) % 1
    const envelope = Math.sin(Math.PI * v) ** 2
    const x = 483 + v * 544
    const y = 70 + ((i * 113) % 295) - v * (i % 2 ? 66 : 44) + 15 * Math.sin(i + v * 5.9)
    if (y < 15) continue
    const size = 2.4 + (i % 3) * 0.74
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(-0.52 + 0.32 * Math.sin(t * 3 + i * 1.7))
    ctx.globalAlpha = f * envelope * Math.min(1, (y - 15) / 18) * (dark ? 0.55 : 0.8)
    ctx.fillStyle = dark ? '#c3ebff' : i % 3 ? '#fffce1' : '#ffe58a'
    ctx.beginPath()
    ctx.ellipse(
      0,
      0,
      size * (1 + 0.22 * Math.sin(t * 3)),
      0.48 + Math.abs(Math.sin(t * 4 + i)) * 1.18,
      0,
      0,
      tau
    )
    ctx.fill()
    ctx.restore()
  }
  for (let i = 0; i < 2; i++) {
    const v = ((t / tau) * 2 + i * 0.41) % 1
    const x = 510 + v * 530,
      y = 288 + i * 54 - v * 95 + Math.sin(4 * v + i) * 20
    const stream = ctx.createLinearGradient(x - 195, y, x, y)
    stream.addColorStop(0, '#ffffff00')
    stream.addColorStop(0.72, dark ? '#94defd' : '#fffaca')
    stream.addColorStop(1, '#ffffff00')
    ctx.globalAlpha = f * 0.44 * Math.sin(Math.PI * v) ** 2
    ctx.strokeStyle = stream
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(x - 192, y + 26)
    ctx.bezierCurveTo(x - 128, y + 48, x - 62, y - 12, x, y)
    ctx.stroke()
  }
  ctx.restore()
}
function rig(plate) {
  const original = plate.querySelector('img')
  const dark = plate.classList.contains('moonlit')
  const hills = new Image()
  const pets = plate.querySelector('.cat-layer')
  const rail = plate.querySelector('.rail-layer')
  const c = pets.getContext('2d')
  let frame,
    stopped = false
  hills.src = import.meta.env.BASE_URL + (dark ? 'moonsea' : 'coast') + '-hills.webp'
  function pet(t, f) {
    if (!frame) return
    c.clearRect(470, 0, 570, 420)
    frame.landscape(c)
    const { tilt, stretch, chin, tail } = catPose(t, f)
    c.save()
    c.translate(627, 385)
    c.rotate(tilt)
    c.scale(1, stretch)
    c.translate(-627, -385)
    frame.body(c)
    c.save()
    c.translate(599, 184)
    c.rotate(chin)
    c.translate(-599, -184)
    frame.head(c)
    c.lineWidth = 0.98
    c.strokeStyle = dark ? '#e6faffb8' : '#ffffffe0'
    for (let i = 0; i < 5; i++) {
      c.beginPath()
      c.moveTo(526, 139 + i * 2.3)
      c.quadraticCurveTo(510, 128 + i * 5, 488 + i * 2, 119 + i * 13)
      c.stroke()
    }
    c.restore()
    drawScarf(c, t, f, dark)
    frame.collar(c)
    c.restore()
    c.save()
    c.translate(650, 370)
    c.rotate(tail)
    c.translate(-650, -370)
    frame.tail(c)
    c.restore()
    seaBreeze(c, t, f, dark)
  }
  const ride = (q, breeze) => frame?.drawTrain(q, breeze?.near, breeze?.far)
  Promise.all([original.decode(), hills.decode()])
    .then(() => {
      if (stopped) return
      frame = {
        head: piece(original, head, 488, 35, 170, 162),
        body: piece(original, body, 519, 165, 220, 238),
        tail: piece(original, tail, 495, 340, 178, 67),
        collar: piece(original, collar, 525, 155, 144, 80),
        drawTrain: createRail(rail, original, hills, dark),
        landscape: background(
          hills,
          'M495 128 L531 86 L532 36 L638 34 L651 102 L659 161 Q738 107 768 139 Q851 77 945 107 L1018 106 L1018 179 L907 175 L872 247 L766 238 L713 276 L721 290 L729 354 L715 374 L683 402 L508 409 L498 388 L519 356 L543 345 L537 307 L550 283 L530 209 L541 182 L490 191Z',
          470,
          0,
          pets,
          5
        ),
      }
      c.translate(-470, 0)
      pet(0, 0)
      ride(0)
      frame.fresh = true
    })
    .catch(() => {}) // Keep the complete illustration if the artwork cannot be decoded.
  return {
    pet,
    ride,
    get fresh() {
      return frame?.fresh
    },
    mark() {
      if (frame) frame.fresh = false
    },
    destroy() {
      stopped = true
      frame = null
    },
  }
}

export function coastMotion(plate) {
  let layers = []
  let gust = 0,
    gv = 0,
    trip = 0,
    phase = 0
  const breeze = trainBreeze()
  const held = new Set()
  const timers = new Map()
  function ensure() {
    if (layers.length) return
    layers = Array.from(plate.querySelectorAll('.paint:has(.cat-layer)'), rig)
  }
  function hold(name, kind, value) {
    const key = name + kind
    if (value) held.add(key)
    else held.delete(key)
  }
  function pulse(name) {
    if (held.has(name + 'mouse')) return
    clearTimeout(timers.get(name))
    hold(name, 'tap', true)
    timers.set(
      name,
      setTimeout(() => hold(name, 'tap', false), name === 'cat' ? 3200 : 2400)
    )
  }
  const on = (name) => held.has(name + 'mouse') || held.has(name + 'key') || held.has(name + 'tap')
  function step(dt) {
    ensure()
    const old = trip,
      was = gust
    ;[gust, gv] = glide(gust, gv, Number(on('cat')), on('cat') ? 4.6 : 4, dt)
    const moving = breeze.active
    trip = advanceRail(trip, on('train'), dt)
    if (moving || old !== trip) breeze.step(trip, dt)
    phase = (phase + (dt * tau) / WIND_PERIOD) % tau
    for (const layer of layers) {
      if (gust || was || layer.fresh) layer.pet(phase, gust)
      if (old !== trip || moving || layer.fresh) layer.ride(trip, breeze)
      layer.mark()
    }
  }
  function stop() {
    held.clear()
    for (const id of timers.values()) clearTimeout(id)
    timers.clear()
    trip = gust = gv = 0
    breeze.reset()
    for (const layer of layers) {
      layer.pet(0, 0)
      layer.ride(0)
    }
  }
  return {
    step,
    hold,
    pulse,
    stop,
    ensure,
    get active() {
      return !!(gust || breeze.active || on('cat') || trip !== Number(on('train')))
    },
    destroy() {
      stop()
      for (const layer of layers) layer.destroy()
    },
  }
}
