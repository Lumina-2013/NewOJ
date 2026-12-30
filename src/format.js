import init, { format } from '@wasm-fmt/clang-format/vite'
import { formatCpp } from './compactCpp'
let ready
self.onmessage = async ({ data: { source, lang, tab } }) => {
  try {
    await (ready ??= init())
    self.postMessage({ text: formatCpp(format, source, lang, tab) })
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
