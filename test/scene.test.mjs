import { trainBreeze, advanceRail } from '../src/coastPhysics.js'
import { waveAt } from '../src/water.js'
import { wind } from '../src/wind.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { framing, balloonSize, flightBounds, skyLevel, spring, isWater } from '../src/sceneGeometry.js'

const sizes = [
  [296, 194],
  [352, 194],
  [612, 194],
  [740, 210],
  [886, 204],
  [1070, 224],
  [1280, 272],
  [1280, 310],
]

test('风景视差覆盖整个头图，猫脸在不同屏幕都位于有效点击区', () => {
  for (const [w, h] of sizes) {
    const f = framing(w, h, false)
    for (const [dx, dy] of [
      [8.5, -5.5],
      [-8.5, 5.5],
    ]) {
      assert.ok(f.x + dx <= 0 && f.y + dy <= 0)
      assert.ok(f.x + f.width + dx >= w && f.y + f.height + dy >= h)
      const faceX = f.x + dx + 0.775 * f.width,
        faceY = f.y + dy + 0.31 * f.height
      assert.ok(faceX > 0.7 * w && faceX < 0.935 * w && faceY > 10 && faceY < h * 0.6)
    }
  }
})

test('拖动热气球的边界保留主操作和昼夜开关的空间', () => {
  for (const [w, h] of sizes) {
    const box = balloonSize(w, h)
    for (const [x, y] of [
      [-100, -200],
      [w + 200, h + 200],
      [w * 0.7, h],
      [w * 0.43, h * 0.4],
    ]) {
      const c = flightBounds(w, h, box, x, y)
      assert.ok(c.x - box.width / 2 >= w * 0.39)
      assert.ok(c.x + box.width / 2 < w)
      assert.ok(c.y - box.height / 2 > 0)
      assert.ok(c.y + box.height / 2 < h)
      if (c.x > w - 72) assert.ok(c.y + box.height / 2 <= h - (w < 630 ? 40 : 46))
    }
  }
})
test('拖动昼夜按钮或滑动画面均可随时反向', () => {
  for (const dial of [false, true]) {
    const half = dial ? 15.5 : -155
    assert.equal(skyLevel(false, half, 1280, dial), 0.5)
    assert.equal(skyLevel(true, -half, 1280, dial), 0.5)
    assert.equal(skyLevel(false, half * 4, 1280, dial), 1)
    assert.equal(skyLevel(true, -half * 4, 1280, dial), 0)
    assert.equal(skyLevel(false, 0, 1280, dial), 0)
    assert.equal(skyLevel(true, 0, 1280, dial), 1)
  }
})
test('松手后回到悬浮位置，不同帧率下都能收敛', () => {
  for (const hz of [24, 60, 144]) {
    let x = 200,
      v = -420
    for (let i = 0; i < hz * 5; i++) [x, v] = spring(x, v, 800, 1 / hz, 12, 4.25)
    assert.ok(Math.abs(x - 800) < 0.1)
  }
})
test('落点按插图坐标分辨天空、水面与山谷', () => {
  assert.equal(isWater(0.32, 0.72, false), true)
  assert.equal(isWater(0.45, 0.37, false), false)
  assert.equal(isWater(0.58, 0.78, true), true)
  assert.equal(isWater(0.7, 0.73, true), false)
})

test('发车和回程分别带动近远树梢，离开后回到原姿态', () => {
  for (const hz of [24, 60, 144]) {
    let q = 0,
      near = 0,
      far = 0
    const breeze = trainBreeze()
    for (let i = 0; i < hz * 9; i++) {
      q = advanceRail(q, i < 2.3 * hz, 1 / hz)
      breeze.step(q, 1 / hz)
      if (i < 2.3 * hz) assert.equal(breeze.far, 0)
      near = Math.max(near, Math.abs(breeze.near))
      far = Math.max(far, Math.abs(breeze.far))
    }
    assert.ok(near > 0.04 && near < 0.066)
    assert.ok(far > 0.03 && far < 0.055)
    assert.equal(breeze.active, false)
    assert.equal(q, 0)
  }
})
test('海面和湖面连续流动，远处波峰慢于前景，轮回边界消隐', () => {
  const row = { seed: 0.5, offset: 0.2, depth: 0.4 }
  for (const mountain of [false, true]) {
    const before = waveAt(row, 0, mountain)
    const after = waveAt(row, 1, mountain)
    assert.equal(after.x < before.x, mountain)
    const far = waveAt({ ...row, depth: 0.1 }, 1, mountain)
    const near = waveAt({ ...row, depth: 0.9 }, 1, mountain)
    assert.ok(Math.abs(far.x - before.x) < Math.abs(near.x - before.x))
    assert.equal(waveAt({ ...row, offset: 0 }, 0, mountain).fade, 0)
  }
})
test('鼠标轨迹只绘制一条短线，停下或清除时不再占用动画帧', () => {
  let strokes = 0
  const ctx = new Proxy(
    {
      createLinearGradient: () => ({ addColorStop() {} }),
      fill() {
        strokes++
      },
    },
    { get: (obj, k) => obj[k] || (() => {}) }
  )
  const fx = wind(ctx, false)
  for (let i = 0; i < 100; i++) {
    const n = strokes
    fx.follow(10 + i * 3, 35 + 10 * Math.cos(i / 10))
    fx.draw(1 / 60, false)
    assert.ok(strokes - n <= 2)
  }
  assert.ok(strokes > 50)
  fx.release()
  for (let i = 0; i < 25; i++) fx.draw(1 / 60, false)
  assert.equal(fx.active, false)
  fx.follow(0, 0)
  fx.clear()
  assert.equal(fx.active, false)
})
