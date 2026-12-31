import { sailingMotion } from './sailingMotion'
import { coastMotion } from './coastMotion'
import { balloonSize, clamp, flightBounds, framing, spring } from './sceneGeometry'
import { sceneEffects } from './sceneEffects'

// Keep high-frequency transforms outside Vue's reactive tree. At rest only the
// ambient details and idle balloon run, at a lower frame rate.
export function createMotion({ root, plate, ship, sailing, canvas, night, react, dragging }) {
  const mountain = !!ship
  const subject = mountain ? null : sailing ? sailingMotion(plate) : coastMotion(plate)
  const fx = sceneEffects(canvas, mountain, sailing)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let w = 0,
    h = 0,
    view,
    box,
    request = 0,
    clock = 0,
    last = 0,
    moveUntil = 0,
    launchTime = -10
  let running = false,
    active = false,
    visible = false,
    motion = false,
    previous
  let targetX = 0,
    targetY = 0,
    panX = 0,
    panY = 0,
    grab = null,
    skipClick = false
  let x = 0,
    y = 0,
    vx = 0,
    vy = 0,
    tilt = 0,
    roll = 0
  const live = () => motion && !reduced.matches
  const art = () => ({ ...view, x: view.x + panX, y: view.y + panY })
  function moveBackdrop() {
    plate.style.transform = 'translate3d(' + (view.x + panX) + 'px,' + (view.y + panY) + 'px,0)'
  }
  function moveBalloon() {
    const center = flightBounds(w, h, box, x, y)
    ship.style.transform =
      'translate3d(' +
      (center.x - box.width / 2) +
      'px,' +
      (center.y - box.height / 2) +
      'px,0) rotate(' +
      tilt +
      'deg)'
  }
  function position() {
    const size = root.getBoundingClientRect()
    if (!size.width || !size.height) return
    if (w !== size.width || h !== size.height) fx.clear()
    w = size.width
    h = size.height
    view = framing(w, h, mountain, sailing)
    plate.style.width = view.width + 'px'
    plate.style.height = view.height + 'px'
    moveBackdrop()
    if (ship) {
      box = balloonSize(w, h)
      ship.style.width = box.width + 'px'
      ship.style.height = box.height + 'px'
      x = box.x
      y = box.y
      vx = vy = 0
      moveBalloon()
    }
    fx.resize(w, h)
  }
  function fly(dt) {
    if (!grab?.moving) {
      const age = clock - launchTime
      const pulse = age >= 0 && age <= 3.55 ? Math.sin((Math.PI * age) / 3.55) ** 2 : 0
      const restX = box.x + Math.sin(clock * 0.61) * w * 0.017 + panX * 1.72 - Math.min(w * 0.095, 98) * pulse
      const restY = box.y + Math.cos(clock * 1.23) * h * 0.029 + panY * 1.32 - h * 0.13 * pulse
      ;[x, vx] = spring(x, vx, restX, dt, 12, 4.25)
      ;[y, vy] = spring(y, vy, restY, dt, 19, 5)
    }
    const angle = clamp(-vx * 0.024, -10, 10) + Math.sin(clock * 0.98) * 1.25
    ;[tilt, roll] = spring(tilt, roll, angle, dt, 28, 5.4)
    moveBalloon()
  }
  function draw(now) {
    if (!running) return
    request = requestAnimationFrame(draw)
    if (now > moveUntil && !grab && !fx.active && !subject?.active && now - last < 1000 / 34) return
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    clock += dt
    const lag = 1 - Math.exp(-dt * 6.7)
    const driftX = targetX + 2.35 * Math.sin(clock * 0.38)
    const driftY = targetY + 1.5 * Math.sin(clock * 0.56)
    if (Math.abs(panX - driftX) + Math.abs(panY - driftY) > 0.012) {
      panX += (driftX - panX) * lag
      panY += (driftY - panY) * lag
      moveBackdrop()
    }
    if (ship) fly(dt)
    subject?.step(dt)
    fx.paint(art(), w, h, clock, dt, night())
  }
  function startOrStop() {
    const next = active && visible && !document.hidden && live() && !!view
    if (running === next) return
    running = next
    if (running) {
      last = performance.now()
      request = requestAnimationFrame(draw)
    } else {
      cancelAnimationFrame(request)
      fx.clear()
      subject?.stop()
      rest()
      endDrag()
      panX = panY = 0
      moveBackdrop()
      if (ship) {
        x = box.x
        y = box.y
        tilt = roll = vx = vy = 0
        launchTime = -10
        moveBalloon()
      }
    }
  }
  function point(e) {
    const rect = root.getBoundingClientRect()
    return { px: e.clientX - rect.left, py: e.clientY - rect.top }
  }
  function pointer(e) {
    if (!view || !e.isPrimary) return
    if (grab && e.pointerId === grab.id) {
      const dx = e.clientX - grab.mx,
        dy = e.clientY - grab.my
      if (!grab.moving && Math.hypot(dx, dy) < 4) return
      grab.moving = true
      dragging(true)
      const next = flightBounds(w, h, box, grab.x + dx, grab.y + dy)
      const elapsed = clamp((e.timeStamp - grab.last) / 1000, 0.009, 0.06)
      grab.last = e.timeStamp
      vx = clamp((next.x - x) / elapsed, -420, 420)
      vy = clamp((next.y - y) / elapsed, -140, 140)
      if (running) fx.breeze(next.x, next.y + box.height * 0.41)
      x = next.x
      y = next.y
      moveBalloon()
      return
    }
    if (!running || e.pointerType === 'touch') return
    const { px, py } = point(e)
    targetX = clamp((0.5 - px / w) * 17, -8.5, 8.5)
    targetY = clamp((0.5 - py / h) * 11, -5.5, 5.5)
    moveUntil = performance.now() + 750
    if (previous) {
      const dx = px - previous.px,
        dy = py - previous.py,
        distance = Math.hypot(dx, dy)
      if (distance > 0.4 && px > w * 0.375 && !e.target.closest('button,.cover-text,.sky-mode'))
        fx.breeze(px, py)
      else fx.release()
    }
    previous = { px, py }
  }
  function rest() {
    targetX = targetY = 0
    previous = null
    fx.release()
    moveUntil = performance.now() + 750
  }
  function changeSky(toNight) {
    if (!running) return
    fx.sunrise(w, h, toNight)
    moveUntil = performance.now() + 1600
  }
  function tap(e) {
    if (!running || e.target.closest('button,.cover-text,.sky-mode')) return
    const { px, py } = point(e)
    const { x, y, width, height } = art()
    fx.touch(px, py, (px - x) / width, (py - y) / height, night(), w)
  }
  function hold(name, kind, value) {
    if (running) subject?.hold(name, kind, value)
  }
  function pulse(name) {
    if (running) subject?.pulse(name)
  }
  function beginDrag(e) {
    if (e.button !== 0 || grab || !view || !e.isPrimary) return
    skipClick = false
    ship.setPointerCapture(e.pointerId)
    const center = flightBounds(w, h, box, x, y)
    grab = {
      id: e.pointerId,
      mx: e.clientX,
      my: e.clientY,
      x: center.x,
      y: center.y,
      last: e.timeStamp,
      moving: false,
    }
    vx = vy = 0
  }
  function endDrag(e) {
    if (!grab || (e && e.pointerId !== grab.id)) return
    const done = grab
    grab = null
    dragging(false)
    if (ship.hasPointerCapture(done.id)) ship.releasePointerCapture(done.id)
    if (!done.moving) return
    skipClick = true
    if (e?.type === 'pointerup') {
      if (e.timeStamp - done.last > 60) vx = vy = 0
      if (running) moveUntil = performance.now() + 2500
      react()
    }
  }
  function launch(e) {
    if (skipClick && e.detail > 0) {
      skipClick = false
      return
    }
    skipClick = false
    if (!box) return
    if (running) {
      launchTime = clock
      vx = -Math.min(165, w * 0.17)
      vy = -84
      moveUntil = performance.now() + 4500
    }
    react()
  }
  function configure(on, enabled) {
    active = on
    motion = enabled
    if (on) position()
    else endDrag()
    startOrStop()
  }
  const resize = new ResizeObserver(() => {
    position()
    startOrStop()
  })
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    startOrStop()
  })
  resize.observe(root)
  intersection.observe(root)
  reduced.addEventListener('change', startOrStop)
  document.addEventListener('visibilitychange', startOrStop)
  return {
    pointer,
    changeSky,
    tap,
    rest,
    hold,
    pulse,
    beginDrag,
    endDrag,
    launch,
    configure,
    destroy() {
      active = false
      endDrag()
      startOrStop()
      subject?.destroy()
      resize.disconnect()
      intersection.disconnect()
      reduced.removeEventListener('change', startOrStop)
      document.removeEventListener('visibilitychange', startOrStop)
    },
  }
}
