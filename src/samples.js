// Some school statements put a complete input/output pair inside a single Markdown fence.
// Require labels at line starts. Do not interpret prose or C++ examples as test data.
export function combinedSamples(tokens) {
  const pairs = []
  for (const token of tokens) {
    if (!['fence', 'code_block'].includes(token.type)) continue
    const text = token.content.replace(/\r\n?/g, '\n').replace(/\n$/, '')
    const markers = [...text.matchAll(/^[ \t]*(?:样例\s*)?(输入|输出|input|output)[ \t]*[：:][ \t]*/gim)]
    if (!markers.length || text.slice(0, markers[0].index).trim() || markers.length % 2) continue
    if (!markers.every((m, i) => (i % 2 === 0) === /^(输入|input)$/i.test(m[1]))) continue
    function field(i) {
      const start = markers[i].index + markers[i][0].length
      const end = markers[i + 1]?.index ?? text.length
      return text.slice(start, end).replace(/^\n/, '').replace(/\n$/, '')
    }
    for (let i = 0; i < markers.length; i += 2) pairs.push({ input: field(i), output: field(i + 1) })
  }
  return pairs
}
