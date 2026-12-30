import test from 'node:test'
import assert from 'node:assert/strict'
import {
  catPose,
  glide,
  hem,
  railPosition,
  advanceRail,
  WIND_PERIOD,
  ARRIVE_SECONDS,
  DEPART_SECONDS,
} from '../src/coastPhysics.js'
const tau = Math.PI * 2
test('围巾两条布带、抬头和呼吸周期的首尾姿态和速度相同', () => {
  const paths = [(t) => catPose(t, 1)]
  for (const short of [false, true]) {
    for (let i = 0; i <= 72; i++) paths.push((t) => hem(i / 72, t, 1, short))
  }
  for (const pose of paths) {
    for (const key of Object.keys(pose(0))) {
      const f = (t) => pose(t)[key]
      assert.ok(Math.abs(f(0) - f(tau)) < 1e-8)
      const slope = (t) => (f(t + 0.0001) - f(t - 0.0001)) / 0.0002
      assert.ok(Math.abs(slope(tau) - slope(0)) < 1e-6)
    }
  }
})

test('围巾结固定，风从根部传到末梢，悬停时猫保持稳定的迎风姿势', () => {
  const pose = catPose(0, 0)
  assert.equal(pose.stretch, 1)
  let f = 0,
    v = 0
  for (let i = 0; i < 144 * WIND_PERIOD * 1.5; i++) {
    const t = ((i / 144) * tau) / WIND_PERIOD
    ;[f, v] = glide(f, v, 1, 4.6, 1 / 144)
    const a = catPose(t, 1),
      b = catPose(t + tau / (144 * WIND_PERIOD), 1)
    assert.ok(Math.abs(a.chin - b.chin) * 144 < 0.021)
    assert.ok(a.chin > 0.05 && a.tilt < 0)
    for (const short of [false, true]) {
      const start = hem(0, t, f, short)
      assert.equal(start.x, 649)
      assert.equal(start.y, 184)
      let x = start.x
      for (let j = 1; j <= 72; j++) {
        const p = hem(j / 72, t, f, short)
        assert.ok(p.x > x && p.x <= 1010)
        assert.ok(p.width > 0 && p.y - p.width > 15)
        x = p.x
      }
    }
  }
})

test('列车向右驶入猫脚下的山坡，松开后从左边房屋后方开回原位', () => {
  for (const hz of [24, 30, 60, 90, 144]) {
    let q = 0
    for (let i = 0; i < hz * (DEPART_SECONDS + 1); i++) {
      const before = railPosition(q)
      q = advanceRail(q, true, 1 / hz)
      const after = railPosition(q)
      assert.ok(after.x >= before.x && after.scale >= before.scale)
      assert.ok(after.x - before.x < 13)
    }
    assert.equal(q, 1)
    const last = railPosition(q)
    assert.ok(last.x - last.scale * 200 > 521)
    q = advanceRail(q, false, 1 / hz)
    assert.ok(railPosition(q).x < 61)
    for (let i = 0; i < hz * (ARRIVE_SECONDS + 0.05); i++) {
      const before = railPosition(q)
      q = advanceRail(q, false, 1 / hz)
      const after = railPosition(q)
      assert.ok(after.x >= before.x && after.scale >= before.scale)
      assert.ok(after.x - before.x < 12)
    }
    assert.equal(q, 0)
    assert.deepEqual(railPosition(q), { x: 423, y: 321, scale: 1 })
  }
})
test('移入后立刻移开、连续进出都不倒车，不在可见区跳帧', () => {
  let q = 0
  for (let i = 0; i < 1500; i++) {
    const prev = railPosition(q)
    q = advanceRail(q, i < 880 && i % 47 < 17, 1 / 60)
    const p = railPosition(q)
    if (p.x < prev.x) assert.ok(prev.x > 752 && p.x < 61)
    else assert.ok(p.x - prev.x < 6)
  }
  assert.equal(q, 0)
})

test('围巾静止时两条布带交叉，未悬停时不随时钟漂移', () => {
  const at = (u, short, t = 0) => hem(u, t, 0, short)
  assert.ok(at(0.25, false).y > at(0.25, true).y)
  assert.ok(at(0.75, false).y < at(0.75, true).y)
  for (const short of [false, true]) {
    for (let i = 0; i <= 72; i++) {
      const u = i / 72
      assert.deepEqual(at(u, short), at(u, short, Math.PI * 1.29))
    }
  }
})
