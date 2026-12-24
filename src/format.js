import init, { format } from '@wasm-fmt/clang-format/vite'
let ready
self.onmessage = async ({ data: { source, lang, tab } }) => {
  try {
    await (ready ??= init())
    const options = {
      BasedOnStyle: 'LLVM',
      IndentWidth: tab,
      ContinuationIndentWidth: tab,
      ColumnLimit: 96,
      SortIncludes: 'Never',
      AllowShortFunctionsOnASingleLine: 'Empty',
      AllowShortIfStatementsOnASingleLine: 'Never',
    }
    self.postMessage({ text: format(source, 'main.' + lang, JSON.stringify(options)) })
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
