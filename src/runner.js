import { CLANG_DRIVER_DEFAULT_ARGS, compilerDiagnostics } from '@live-codes/clang-wasm/toolchain'

// A single worker holds only the last binary. Every execution gets fresh stdin and a new WASI instance.
export function createRunner(toolchain, phase) {
  let last
  return async function run(lang, source, input) {
    const cached = last?.lang === lang && last.source === source
    if (!cached) {
      phase('compile')
      const build = await toolchain.lock(() =>
        toolchain.captureCompilerOutput(() =>
          toolchain.runtime.compileArtifact(source, {
            language: lang === 'cpp' ? 'CPP' : 'C',
            fileName: 'main.' + lang,
            compileArgs: [...CLANG_DRIVER_DEFAULT_ARGS, lang === 'cpp' ? '-std=gnu++17' : '-std=gnu17'],
          })
        )
      )
      if (build.error) {
        const diagnostics = compilerDiagnostics(build.raw).join('\n') || build.error.message
        return { error: diagnostics.slice(0, 5000) }
      }
      last = { lang, source, binary: build.result }
    }
    phase('run')
    let out = '',
      errors = '',
      stdin = input + '\n'
    const start = performance.now()
    const { exitCode } = await toolchain.execute(last.binary, {
      args: [],
      stdin() {
        const data = stdin
        stdin = null
        return data
      },
      stdout(chunk) {
        if (out.length + chunk.length > 30000) throw Error('输出超过 30000 个字符。')
        out += chunk
      },
      stderr(chunk) {
        if (errors.length < 5000) errors += chunk.slice(0, 5000 - errors.length)
      },
    })
    return {
      out: out.replace(/\u001b\[[0-9;]*[A-Za-z]/g, ''),
      error: exitCode ? errors || '退出码 ' + exitCode : '',
      runMs: Math.round(performance.now() - start),
      cached,
    }
  }
}
