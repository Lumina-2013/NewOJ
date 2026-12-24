import { copyFile, readFile, writeFile } from 'node:fs/promises'
const root = 'node_modules/@live-codes/clang-wasm/'
await copyFile(root + 'THIRD-PARTY-NOTICES.md', 'dist/CLANG-NOTICES.md')
const manifest = JSON.parse(await readFile('package-lock.json', 'utf8'))
const notices = []
for (const dir of Object.keys(manifest.packages)) {
  if (!dir) continue
  for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'OFL.txt', 'LICENSE-MIT']) {
    try {
      const license = await readFile(dir + '/' + name, 'utf8')
      notices.push(dir.split('node_modules/').at(-1) + '\n\n' + license)
      break
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
    }
  }
}
await writeFile('dist/THIRD-PARTY.txt', notices.join('\n\n**************************\n\n'))
