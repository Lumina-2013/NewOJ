// Shared crop origin on both 2172 × 724 paintings. All paths below use the
// 1040 × 435 detail coordinate system, independent of viewport zoom and pan.
export const origin = { x: 1100, y: 120 }

export function surface(w, h) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d')
}

export function piece(image, path, x, y, w, h) {
  const brush = surface(w, h)
  brush.translate(-x, -y)
  brush.clip(new Path2D(path))
  brush.drawImage(image, origin.x + x, origin.y + y, w, h, x, y, w, h)
  return (ctx) => ctx.drawImage(brush.canvas, x, y)
}

// Cache a feathered patch of the landscape without the moving subject.
export function background(hills, shape, x, y, canvas, blur) {
  const pen = surface(canvas.width, canvas.height)
  pen.translate(-x, -y)
  const path = new Path2D(shape)
  pen.filter = 'blur(' + blur + 'px)'
  pen.fill(path)
  pen.filter = 'none'
  pen.fill(path)
  pen.globalCompositeOperation = 'source-in'
  pen.drawImage(hills, 0, 0, 1040, 435)
  return (ctx) => ctx.drawImage(pen.canvas, x, y)
}
