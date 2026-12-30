import { readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import sharp from 'sharp'
import pngToIco from 'png-to-ico'

const root = resolve(import.meta.dirname, '..')
const dir = resolve(root, 'build')
await mkdir(dir, { recursive: true })

const iconSvg = await readFile(resolve(dir, 'icon.svg'))
await sharp(iconSvg).resize(512, 512).png().toFile(resolve(dir, 'icon.png'))

const tempPng = resolve(dir, 'icon-256.png')
await sharp(iconSvg).resize(256, 256).png().toFile(tempPng)
const ico = await pngToIco(tempPng)
await writeFile(resolve(dir, 'icon.ico'), ico)
await rm(tempPng)

const coast = await sharp(resolve(root, 'public/coast.webp'))
  .extract({ left: 1428, top: 0, width: 525, height: 724 })
  .resize(328, 452)
  .png()
  .toBuffer()
const brand = await sharp(iconSvg).resize(144, 144).png().toBuffer()
const sidebarSvg = Buffer.from(
  (await readFile(resolve(dir, 'panorama.svg'), 'utf8'))
    .replace('LANDSCAPE', coast.toString('base64'))
    .replace('BRAND', brand.toString('base64'))
)
const { data, info } = await sharp(sidebarSvg, { density: 144 })
  .resize(164, 314)
  .removeAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true })

const width = info.width,
  height = info.height,
  rowSize = Math.ceil((width * 3) / 4) * 4
const bmp = Buffer.alloc(54 + rowSize * height)
bmp.write('BM', 0)
bmp.writeUInt32LE(bmp.length, 2)
bmp.writeUInt32LE(54, 10)
bmp.writeUInt32LE(40, 14)
bmp.writeInt32LE(width, 18)
bmp.writeInt32LE(height, 22)
bmp.writeUInt16LE(1, 26)
bmp.writeUInt16LE(24, 28)
bmp.writeUInt32LE(rowSize * height, 34)
bmp.writeInt32LE(2835, 38)
bmp.writeInt32LE(2835, 42)
for (let y = 0; y < height; y++) {
  const srcRow = (height - 1 - y) * width * 3
  const dstRow = 54 + y * rowSize
  for (let x = 0; x < width; x++) {
    const s = srcRow + x * 3,
      d = dstRow + x * 3
    bmp[d] = data[s + 2]
    bmp[d + 1] = data[s + 1]
    bmp[d + 2] = data[s]
  }
}
await writeFile(resolve(dir, 'installerSidebar.bmp'), bmp)
await sharp(sidebarSvg, { density: 144 }).resize(164, 314).png().toFile(resolve(dir, 'sidebar-preview.png'))

console.log('已生成 build/icon.png、icon.ico、installerSidebar.bmp')
