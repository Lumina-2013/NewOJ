// Local script execution for the desktop window. Scripts run natively as the
// current OS user, outside the Clang WebAssembly sandbox, so callers must
// require explicit confirmation in the interface before invoking them.

export const SCRIPT_KINDS = ['powershell', 'node', 'batch', 'python']
export const SCRIPT_LIMIT = 200000
export const SCRIPT_STDIN_LIMIT = 100000
export const SCRIPT_OUTPUT_LIMIT = 256 * 1024
export const SCRIPT_TIMEOUT = 10 * 60 * 1000

const EXTENSIONS = {
  powershell: 'ps1',
  node: 'mjs',
  batch: 'cmd',
  python: 'py',
}

export function scriptExtension(kind) {
  return EXTENSIONS[kind] || ''
}

// Node.js scripts may be written as ES modules or CommonJS. Pick the matching
// extension so imported .js files using require() work as well as import/export.
export function nodeScriptExtension(source) {
  const text = String(source ?? '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
  const esm =
    /(^|[;\n])\s*import\s+(?:[\w$*{'"]|\()/.test(text) ||
    /(^|[;\n])\s*export\s+(?:default\b|const\b|let\b|var\b|function\b|async\b|class\b|\{|\*)/.test(text)
  return esm ? 'mjs' : 'cjs'
}

export function scriptKindFromName(name) {
  const ext = String(name || '')
    .toLowerCase()
    .split('.')
    .pop()
  if (ext === 'ps1') return 'powershell'
  if (ext === 'js' || ext === 'mjs' || ext === 'cjs') return 'node'
  if (ext === 'cmd' || ext === 'bat') return 'batch'
  if (ext === 'py') return 'python'
  return ''
}

// Prepare the text written to the temporary script file. PowerShell 5.1 needs a
// UTF-8 BOM to decode Chinese text, and both PowerShell and cmd need their code
// pages switched so redirected output arrives as UTF-8.
export function prepareScript(kind, source) {
  const text = String(source ?? '').replace(/^\uFEFF/, '')
  if (kind === 'powershell') {
    return (
      '\uFEFF' +
      '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)\r\n' +
      '$OutputEncoding = [Console]::OutputEncoding\r\n' +
      text.replace(/\r?\n/g, '\r\n')
    )
  }
  if (kind === 'batch') {
    return '@chcp 65001 >nul\r\n' + text.replace(/\r?\n/g, '\r\n')
  }
  return text
}

export function interpreterFor(kind, { execPath, env = process.env, platform = process.platform } = {}) {
  const base = { ...env }
  delete base.ELECTRON_RUN_AS_NODE
  if (kind === 'powershell') {
    return {
      command: platform === 'win32' ? 'powershell.exe' : 'pwsh',
      args: (file) => ['-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file],
      env: base,
    }
  }
  if (kind === 'node') {
    // Electron's own executable can act as Node.js, so Node scripts work on
    // machines that have never installed Node.js separately.
    return {
      command: execPath,
      args: (file) => [file],
      env: { ...base, ELECTRON_RUN_AS_NODE: '1' },
    }
  }
  if (kind === 'batch') {
    if (platform === 'win32')
      return {
        command: env.ComSpec || 'cmd.exe',
        // cmd /s strips the outer pair of quotes. Keep the file path in an
        // environment variable so spaces and punctuation stay in one path.
        args: () => ['/d', '/v:off', '/s', '/c', '""%NEWOJ_BATCH_FILE%""'],
        env: base,
        batchFile: true,
      }
    return { command: 'sh', args: (file) => [file], env: base }
  }
  if (kind === 'python') {
    return {
      command: platform === 'win32' ? 'python' : 'python3',
      args: (file) => [file],
      env: { ...base, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' },
    }
  }
  throw Error('不支持的脚本类型。')
}
