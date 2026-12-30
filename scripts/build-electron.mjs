import { build } from 'esbuild'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
if (!existsSync(resolve(root, 'dist', 'index.html'))) {
  console.error('请先运行 npm run build 生成 dist。')
  process.exit(1)
}

await build({
  absWorkingDir: root,
  entryPoints: ['electron/main.mjs'],
  outfile: 'electron/main.bundle.cjs',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  logLevel: 'info',
})

console.log('已生成 electron/main.bundle.cjs')
