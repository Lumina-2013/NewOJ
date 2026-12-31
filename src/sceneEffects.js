import { wind } from './wind'
import { water } from './water'
import { clamp, isWater } from './sceneGeometry'

const tau = Math.PI * 2
const { sin, cos, PI } = Math
const rand = (lo, hi) => lo + Math.random() * (hi - lo)
const spark = 'M0 -5 Q.5 -.6 4 0 Q.5 .6 0 5 Q-.5 .6 -4 0 Q-.5 -.6 0 -5Z'

// All animated details are drawn independently of the painted landscape, in CSS pixels.
export function sceneEffects(canvas, mountain, sailing) {
  const ctx = canvas.getContext('2d')
  const pool = []
  const starShape = new Path2D(spark)
  const ribbon = wind(ctx, mountain)
  const currents = water(mountain, sailing)
  const dust = Array.from({ length: 28 }, (_, i) => ({
    u: rand(0.21, 1),
    v: rand(0.05, 0.41),
    seed: i * 2.4,
    s: rand(0.21, 0.83),
  }))
  const glow = document.createElement('canvas')
  glow.width = glow.height = 48
  const lamp = glow.getContext('2d')
  const grad = lamp.createRadialGradient(24, 24, 0, 24, 24, 24)
  grad.addColorStop(0, '#fffedd')
  grad.addColorStop(0.1, '#ffefab')
  grad.addColorStop(0.28, '#ffd7657a')
  grad.addColorStop(1, '#ff992100')
  lamp.fillStyle = grad
  lamp.fillRect(0, 0, 48, 48)
  function light(x, y, r) {
    ctx.drawImage(glow, x - r, y - r, r * 2, r * 2)
  }
  function glint(x, y, s, color, shape = starShape, angle = 0) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.scale(s, s)
    ctx.fillStyle = color
    ctx.fill(shape)
    ctx.restore()
  }
  function push(type, x, y, life, options = {}) {
    if (pool.length >= 68) pool.shift()
    pool.push({ type, x, y, life, age: 0, s: 1, phase: rand(0, tau), dx: 0, dy: 0, ...options })
  }
  function meteors(x, y) {
    for (let i = 0; i < 4; i++)
      push('meteor', x + rand(-58, 65), y + rand(-16, 20), rand(0.76, 1.16), {
        age: -i * 0.21,
        s: rand(0.62, 1.14),
      })
  }
  function touch(x, y, u, v, night, w) {
    if (isWater(u, v, mountain, sailing)) {
      for (let i = 0; i < 3; i++) push('ring', x, y, 1.5, { age: -i * 0.2 })
      for (let i = 0; i < 7; i++) push('drop', x, y, 0.62, { dx: rand(-25, 25), dy: rand(-26, -9) })
    } else if (night) meteors(x, y)
    else {
      const sign = x > w * 0.69 ? -1 : 1
      for (let i = 0; i < 5; i++) {
        push('bird', x + rand(-10, 10), y + rand(-9, 10), rand(2.65, 3.85), {
          dx: sign * rand(104, 275),
          dy: rand(-126, -50),
          age: -i * 0.046,
          s: rand(0.55, 1.1),
        })
      }
    }
  }
  function gull(x, y, s, phase, dir) {
    const tip = sin(phase) * 6.8
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(dir * s, s)
    ctx.rotate(-0.18)
    ctx.fillStyle = mountain ? '#783b29' : '#fcffff'
    ctx.beginPath()
    ctx.moveTo(-10, tip)
    ctx.quadraticCurveTo(-4, tip * 0.4 - 1, 0, 0)
    ctx.quadraticCurveTo(5, tip * 0.5 - 1, 10, tip - 1.4)
    ctx.quadraticCurveTo(5, tip * 0.51 + 1, 0, 2.3)
    ctx.quadraticCurveTo(-5, tip * 0.3 + 1, -10, tip)
    ctx.fill()
    if (!mountain) {
      ctx.strokeStyle = '#29688988'
      ctx.lineWidth = 0.75
      ctx.stroke()
    }
    ctx.restore()
  }
  // Draw wind, distant birds, the river reflection and polar light in landscape coordinates.
  let dusk = null
  function atmosphere(art, w, h, t, night, dt) {
    if (dusk === null) dusk = Number(night)
    dusk += (Number(night) - dusk) * (1 - Math.exp(-dt * 4.8))
    const { x, y, width: W, height: H } = art
    ctx.save()
    ctx.translate(x, y)
    if (sailing && dusk > 0.02) {
      ctx.save()
      ctx.translate(W * (1979 / 2172), H * (132 / 724))
      ctx.rotate(-0.18 + 0.22 * sin(t * 0.76))
      const length = W * 0.35
      const beam = ctx.createLinearGradient(0, 0, -length, 0)
      beam.addColorStop(0, '#fff6c0')
      beam.addColorStop(1, '#ffe4ac00')
      ctx.fillStyle = beam
      ctx.globalCompositeOperation = 'screen'
      for (let i = 1; i <= 6; i++) {
        ctx.globalAlpha = dusk * (0.055 + 0.021 * sin(t * 0.76))
        ctx.beginPath()
        ctx.moveTo(0, -2)
        ctx.lineTo(-length, -length * 0.022 * i)
        ctx.lineTo(-length, length * 0.022 * i)
        ctx.lineTo(0, 2)
        ctx.fill()
      }
      ctx.globalAlpha = dusk * 0.86
      light(0, 0, 20 + 6 * sin(t * 0.76))
      ctx.restore()
    }
    if (mountain && dusk > 0.025) {
      ctx.globalCompositeOperation = 'screen'
      for (let i = 0; i < 3; i++) {
        const g = ctx.createLinearGradient(0.33 * W, 0, 0.96 * W, 0)
        g.addColorStop(0, '#45ffef00')
        g.addColorStop(0.43, '#3cffe4')
        g.addColorStop(0.72, i === 1 ? '#ff83f9' : '#5ef6ff')
        g.addColorStop(1, '#6597ff00')
        ctx.fillStyle = g
        const wave = (u) =>
          H *
          (0.43 -
            0.2 * u +
            0.037 * Math.cos(u * 13 + t * 0.77 + i * 0.37) +
            0.026 * Math.sin(u * 24 - t * 0.57) +
            0.022 * i)
        for (let k = 0; k < 9; k++) {
          ctx.globalAlpha = dusk * (0.029 - 0.0029 * k)
          ctx.beginPath()
          for (let j = 0; j <= 68; j++) {
            const u = j / 68
            ctx.lineTo(W * (0.32 + u * 0.64), wave(u))
          }
          for (let j = 68; j >= 0; j--) {
            const u = j / 68
            ctx.lineTo(
              W * (0.32 + u * 0.64),
              wave(u) - H * (0.01 + 0.018 * k) * (0.85 + 0.23 * Math.sin(u * 19 + t))
            )
          }
          ctx.fill()
        }
      }
      ctx.globalCompositeOperation = 'source-over'
    }
    if (!night) {
      const u = (t * 0.034 + 0.22) % 1
      for (let i = 0; i < 3; i++) {
        const z = u - i * 0.031
        if (z <= 0 || z > 0.99) continue
        ctx.globalAlpha = 0.87 * clamp(Math.min(z, 1 - z) * 8, 0, 1)
        const v = 0.36 + 0.057 * Math.cos(t * 0.68 + i * 0.52) + 0.03 * i
        gull(
          W * (mountain ? 0.41 + z * 0.55 : 0.7 - z * 0.43),
          H * v,
          (mountain ? 0.46 : 0.66) - i * 0.075,
          t * 4.2 + i * 2,
          mountain ? 1 : -1
        )
      }
    }
    for (let i = 0; !sailing && i < 14; i++) {
      const z = (t * (0.036 + 0.004 * (i % 4)) + i * 0.618) % 1
      const px = W * (1.02 - z * (mountain ? 0.54 : 0.43)) + 15 * Math.sin(i * 3 + t)
      const py = H * (0.43 + 0.55 * z + 0.19 * Math.sin(i * 4.6)) + 13 * Math.sin(i + t * 1.4)
      ctx.globalAlpha = 0.72 * Math.sin(z * PI) ** 0.7
      if (night) {
        light(px, py, 4.2 + 2.3 * Math.sin(t * 2.7 + i))
      } else {
        ctx.beginPath()
        ctx.ellipse(
          px,
          py,
          0.6 + Math.abs(Math.sin(3 * t + i)) * 1.16,
          1.9 + (i % 4) * 0.58,
          2 * t + i,
          0,
          tau
        )
        ctx.fillStyle = i % 3 === 0 ? (mountain ? '#ff9f52' : '#fafaad') : '#fffdf2'
        ctx.fill()
      }
    }
    if (mountain && !night) {
      ctx.globalAlpha = 0.22 + 0.09 * Math.sin(t * 0.83)
      const r = W * 0.085
      const g = ctx.createRadialGradient(W * 0.567, H * 0.456, 0, W * 0.567, H * 0.456, r)
      g.addColorStop(0, '#fffad4')
      g.addColorStop(1, '#ffe69a00')
      ctx.fillStyle = g
      ctx.fillRect(W * 0.567 - r, H * 0.456 - r, r * 2, r * 2)
    }
    ctx.restore()
  }
  function sunrise(w, h, dark) {
    for (let i = 0; i < 15; i++)
      push('wake', w * (0.38 + i * 0.045), h * (0.13 + 0.65 * Math.random()), 1.1, {
        s: rand(0.4, 1),
        dx: dark ? -33 : 37,
        dy: rand(-17, -52),
        age: -(dark ? 14 - i : i) * 0.034,
        cool: dark,
      })
    if (dark) meteors(w * 0.63, h * 0.24)
  }
  function ambient(art, w, h, t, night) {
    dust.forEach(({ u, v, seed, s }, i) => {
      const pulse = Math.max(0, cos(t * (0.82 + s) + seed)) ** 5
      const x = art.x + art.width * u,
        y = art.y + art.height * v
      if (night && y < h * 0.5 && pulse > 0.05) {
        ctx.globalAlpha = pulse * 0.89
        glint(x, y, s, '#edffff')
      }
      if (!sailing && i % 2 === 0) {
        const px = w * (0.43 + 0.56 * ((i * 0.137 + t * 0.009) % 1)) + 10 * cos(t * 0.98 + seed)
        const py = h * (0.77 + cos(seed) * 0.17) + 13 * sin(t * 0.74 + seed)
        ctx.globalAlpha = 0.76 * (0.5 + 0.5 * sin(t * 1.36 + seed))
        if (night || mountain) light(px, py, 4 + 8 * s)
        else {
          ctx.beginPath()
          ctx.ellipse(px, py, 1.8 * s, 3 * s, t + seed, 0, tau)
          ctx.fillStyle = '#fffddd'
          ctx.fill()
        }
      }
    })
    ctx.globalAlpha = 1
  }
  function paint(art, w, h, t, dt, night) {
    ctx.clearRect(0, 0, w, h)
    atmosphere(art, w, h, t, night, dt)
    currents(ctx, art, t, night)
    ambient(art, w, h, t, night)
    ribbon.draw(dt, night)
    for (let i = pool.length - 1; i >= 0; i--) {
      const p = pool[i]
      p.age += dt
      if (p.age < 0) continue
      const a = p.age / p.life
      if (a >= 1) {
        pool.splice(i, 1)
        continue
      }
      const ease = 1 - (1 - a) ** 2
      const x = p.x + p.dx * ease,
        y = p.y + p.dy * ease
      ctx.globalAlpha = Math.min(a * 9, 1, (1 - a) * 2.4)
      switch (p.type) {
        case 'wake':
          if (p.cool) glint(x, y, p.s * (1 - a), '#e2fcff')
          else light(x, y, p.s * 12)
          break
        case 'bird':
          gull(p.x + p.dx * a, y + sin(a * 7) * 8, p.s * (1 - a * 0.52), p.phase + a * 21, Math.sign(p.dx))
          break
        case 'ring':
          ctx.strokeStyle = '#ffffffd9'
          ctx.lineWidth = 1.35 - a
          ctx.beginPath()
          ctx.ellipse(x, y, ease * 56, ease * 12, 0, 0, tau)
          ctx.stroke()
          break
        case 'drop':
          ctx.fillStyle = '#fff'
          ctx.beginPath()
          ctx.arc(x, p.y + p.dy * 4 * a * (1 - a), 1.65 - a, 0, tau)
          ctx.fill()
          break
        case 'meteor': {
          const mx = x + 144 - 320 * a,
            my = y - 60 + 123 * a
          const tail = ctx.createLinearGradient(mx, my, mx + 112, my - 43)
          tail.addColorStop(0, '#ffffff')
          tail.addColorStop(0.35, '#9be7ffad')
          tail.addColorStop(1, '#a5e7ff00')
          ctx.fillStyle = tail
          ctx.beginPath()
          ctx.moveTo(mx, my - p.s)
          ctx.lineTo(mx + 112, my - 43)
          ctx.lineTo(mx, my + p.s)
          ctx.fill()
          glint(mx, my, p.s, '#fff')
          break
        }
      }
    }
    ctx.globalAlpha = 1
  }
  return {
    paint,
    touch,
    breeze: ribbon.follow,
    release: ribbon.release,
    sunrise,
    resize(w, h) {
      const scale = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
    },
    clear() {
      pool.length = 0
      ribbon.clear()
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    },
    get active() {
      return pool.length > 0 || ribbon.active
    },
  }
}
