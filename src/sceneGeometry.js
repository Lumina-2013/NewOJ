// The illustration, its alternate poses and its hit target share one 3:1 coordinate system.
export const clamp = (v, low, high) => Math.max(low, Math.min(high, v))

export function framing(w, h, mountain, sailing = false) {
  const width = Math.max(w + 24, 3 * (h + 18))
  const height = width / 3
  const narrow = w < h * 3
  return {
    width,
    height,
    x: (w - width) * (narrow ? (mountain ? 0.57 : sailing ? 0.61 : 0.72) : 0.5),
    y: (h - height) * (mountain ? 0.47 : 0.435),
  }
}

export function balloonSize(w, h) {
  const height = Math.min(h * (w < 630 ? 0.64 : 0.76), w * 0.39)
  const width = (height * 2) / 3
  return { width, height, x: w * (w < 630 ? 0.805 : 0.756), y: h * (w < 630 ? 0.42 : 0.47) }
}

// Stop the gondola before it reaches the buttons, the page title or the edge of the frame.
export function flightBounds(w, h, box, x, y) {
  const small = w < 630
  const maxX = small ? w - box.width / 2 - 9 : Math.min(w - box.width / 2 - 9, w - 102 - box.width * 0.23)
  const left = Math.min(maxX, w * (small ? 0.565 : 0.4) + box.width / 2)
  const cx = clamp(x, left, maxX)
  const minY = box.height / 2 + 9
  const controls = small ? 84 : 111
  const nearSwitch = clamp((cx + box.width * 0.19 - w + controls + 36) / 36, 0, 1)
  const floor = 9 + nearSwitch * (small ? 40 : 48)
  return { x: cx, y: clamp(y, minY, Math.max(minY, h - box.height / 2 - floor)) }
}

// A swipe in the illustration pulls the new sky from the edge. Moving the
// switch itself follows the thumb, so its direction is reversed.
export function skyLevel(initialNight, dx, width, dial) {
  const distance = dial ? 31 : clamp(width * 0.34, 88, 310)
  return clamp(Number(initialNight) + (dial ? dx : -dx) / distance, 0, 1)
}

export function spring(pos, speed, rest, dt, tension, drag) {
  const nextSpeed = (speed + (rest - pos) * tension * dt) * Math.exp(-drag * dt)
  return [pos + nextSpeed * dt, nextSpeed]
}

export function isWater(u, v, mountain, sailing = false) {
  if (sailing) return v > (u > 0.56 && u < 0.77 ? 0.74 : u > 0.77 ? 0.69 : 0.65)
  if (mountain) return v > 0.733 && v < 0.89 && u > 0.48 && u < 0.66
  return (v > 0.645 && u < 0.38) || (v > 0.755 && u < 0.48) || (v > 0.83 && u < 0.545)
}
