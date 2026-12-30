import { clamp } from './sceneGeometry.js'

// Exact critically damped response. Reversing the target retains position and speed.
export function glide(x, v, target, rate, dt) {
  const e = Math.exp(-rate * dt)
  const offset = x - target,
    slope = v + rate * offset
  const pos = target + (offset + slope * dt) * e,
    speed = (v - rate * slope * dt) * e
  return Math.abs(pos - target) < 0.0003 && Math.abs(speed) < 0.002 ? [target, 0] : [pos, speed]
}
// The track is a one-way loop. Zero is the stop on the bridge. +1 and -1
// are both fully occluded, respectively behind the grassy bank and the village.
export const DEPART_SECONDS = 1.86
export const ARRIVE_SECONDS = 2.52
export function advanceRail(q, hovered, dt) {
  if (q === 0 && !hovered) return 0
  if (q === 1) {
    if (hovered) return 1
    q = -1
  }
  if (q < 0) return Math.min(0, q + dt / ARRIVE_SECONDS)
  return Math.min(1, q + dt / DEPART_SECONDS)
}

export function railPosition(q) {
  const p = clamp(Math.abs(q), 0, 1)
  // The locomotive eases away from the stop, coasts past the hill, then
  // approaches at speed from behind the house and brakes into the same stop.
  const distance = p * p * (1.5 - 0.5 * p)
  const x = 423 + distance * (q < 0 ? -394 : 338)
  const scale = 1 + distance * (q < 0 ? -0.54 : 0.16)
  return { x, y: 321 + distance * (q < 0 ? 2.7 : -1.8), scale }
}

export const WIND_PERIOD = 7.8
const tau = Math.PI * 2
const smooth = (x) => x * x * (3 - 2 * x)
export function catPose(phase, strength) {
  // Let the silhouette settle into the breeze. No high-frequency whole-body shake.
  const breath = Math.sin(phase * 2 - 0.65)
  return {
    tilt: strength * (-0.011 + 0.0035 * Math.sin(phase - 0.8)),
    stretch: 1 + strength * (0.012 + 0.0048 * breath),
    chin: strength * (0.063 + 0.009 * Math.sin(phase * 2 - 1.04)),
    tail: strength * (0.035 + 0.023 * Math.sin(phase - 0.35)),
  }
}

// The two tails cross in the resting pose. Interpolate the broad arcs of the
// painted scarf with a Catmull-Rom spline, then let the wind unroll each tail.
const resting = [
  [0, 19, 23, 2, -31, -54, -56, -39, -45],
  [0, -8, -20, -22, -12, 4, 11, 30, 41],
]
function drape(u, short) {
  const points = resting[Number(short)]
  const index = u * (points.length - 1)
  const i = Math.min(points.length - 2, Math.floor(index))
  const [a, b, c, d] = [
    points[Math.max(0, i - 1)],
    points[i],
    points[i + 1],
    points[Math.min(i + 2, points.length - 1)],
  ]
  const v = index - i
  return b + 0.5 * v * (c - a + v * (2 * a - 5 * b + 4 * c - d + v * (3 * (b - c) + d - a)))
}

export function hem(u, phase, wind, short) {
  // The wave travels away from the collar. Keep its position and velocity
  // periodic even at the edge threads, where changes are easiest to spot.
  const f = smooth(clamp((wind - u * 0.25) / 0.75, 0, 1))
  const travel = phase * 2 - u * 6.3 - (short ? 1.2 : 0)
  const gust = Math.sin(phase - u * 2.8)
  const crest = Math.sin(travel + 0.32 * gust)
  const fold = Math.sin(travel + 1.17)
  const lift = (short ? -10 : -83) * u + Math.sin(u * Math.PI) * (short ? 8 : -9)
  const ripple = (short ? 23 : 32) * crest + 8 * gust + 3 * Math.sin(travel * 2 + 1)
  const y = drape(u, short) * (1 - f) + (lift + u ** 0.8 * ripple) * f
  const spread = Math.min(1, 0.46 + 3.8 * u)
  const fabric = (short ? 12.5 : 15.5) * spread
  const twist = (1 - f) * Math.sin(10 * u + (short ? -1.4 : 1.6)) + f * fold
  return {
    x: 649 + u * ((short ? 206 : 334) + f * (short ? 60 : 14) - f * (4 * fold + 4 * gust)),
    y: 184 + y,
    width: fabric * (1 + 0.16 * twist + 0.11 * Math.sin(Math.PI * u)),
    fold: f ? f * fold : 0,
  }
}
