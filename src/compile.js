import { createCompiler } from '@live-codes/clang-wasm'
let compiler, previous
self.onmessage = async ({ data: { lang, source, input, baseUrl } }) => {
  try {
    if (!compiler || previous !== lang) {
      compiler = await createCompiler(lang, {
        baseUrl: new URL(baseUrl),
        std: lang === 'cpp' ? 'gnu++17' : 'gnu17',
      })
      previous = lang
    }
    self.postMessage({ ready: true })
    // libc++ doesn't provide GCC's umbrella header.
    if (lang === 'cpp')
      source = source.replace(
        /^\s*#\s*include\s*[<"]bits\/stdc\+\+\.h[>"]/gm,
        'iostream algorithm vector map set string array cmath cstdio cstdlib cstring queue stack numeric utility limits functional tuple iomanip sstream bitset cstdint climits unordered_map unordered_set random iterator deque list cassert'
          .split(' ')
          .map((s) => '#include <' + s + '>')
          .join('\n') + '\n#line 2'
      )
    const { stdout, errors, exitCode, stderr } = await compiler.run(source, input + '\n')
    self.postMessage({
      out: stdout.slice(0, 30000),
      error: errors.length
        ? errors.join('\n').slice(0, 5000)
        : exitCode
          ? stderr || '退出码 ' + exitCode
          : '',
    })
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
