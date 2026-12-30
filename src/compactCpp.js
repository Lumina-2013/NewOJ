// Clang decides indentation, line breaks and brace placement. This second pass
// removes only padding *between* preprocessing tokens. Never edit whitespace
// inside literals, directives, comments or a clang-format off region.
const word = /[\p{ID_Start}_$][\p{ID_Continue}$]*/uy
const number = /(?:\d|\.(?=\d))(?:[eEpP][+-]|[\p{ID_Continue}.$]|'[\p{ID_Continue}])*/uy
const rawStart = /(?:u8|u|U|L)?R"([^\s()\\]{0,16})\(/y
const quotedStart = /(?:u8|u|U|L)?["']/y
const operator =
  /%:%:|>>=|<<=|<=>|->\*|\.\.\.|::|\.\*|->|\+\+|--|<<|>>|&&|\|\||##|<:|:>|<%|%>|%:|[-+*/%&|^=<>!]=/y
// Joining two formerly separate tokens must never turn them into a new
// operator, digraph, comment, literal suffix, identifier or exponent.
const joins = /^(?:->|\+\+|--|<<|>>|&&|\|\||##|<:|:>|<%|%>|%:|[-+*/%&|^=<>!]=|::|\.[.*0-9]|\/[/*]|\?\?)$/

function read(re, source, index) {
  re.lastIndex = index
  return re.exec(source)
}

function literalEnd(text, index, quote) {
  for (let i = index; i < text.length; i++) {
    if (text[i] === quote) return i + 1
    if (text[i] === '\\') i++
    else if (text[i] === '\n') return i
  }
  return text.length
}

function directiveEnd(text, index) {
  let end = text.indexOf('\n', index)
  while (end >= 0 && text[end - 1] === '\\') end = text.indexOf('\n', end + 1)
  return end < 0 ? text.length : end
}

function nextToken(text, index) {
  if (text.startsWith('//', index)) return ['comment', directiveEnd(text, index)]
  if (text.startsWith('/*', index)) {
    const end = text.indexOf('*/', index + 2)
    return ['comment', end < 0 ? text.length : end + 2]
  }
  const raw = read(rawStart, text, index)
  if (raw) {
    const close = ')' + raw[1] + '"'
    const end = text.indexOf(close, index + raw[0].length)
    return ['literal', end < 0 ? text.length : end + close.length]
  }
  const quote = read(quotedStart, text, index)
  if (quote) return ['literal', literalEnd(text, index + quote[0].length, quote[0].at(-1))]
  if (read(word, text, index)) return ['word', word.lastIndex]
  if (read(number, text, index)) return ['number', number.lastIndex]
  if (read(operator, text, index)) return ['punct', operator.lastIndex]
  return ['punct', index + 1]
}

function needsSpace(type, last, kind, value) {
  if (type === 'comment' || kind === 'comment') return true
  if (type !== 'punct' && kind !== 'punct') return true
  const pair = last.at(-1) + value[0]
  if (joins.test(pair)) return true
  if ((last === '->' && value === '*') || (last === '<=' && value === '>')) return true
  if (type === 'number' && (value[0] === '.' || /[eEpP][+-]/.test(pair))) return true
  return last.endsWith('\\') || value.startsWith('\\')
}

export function compactCpp(input) {
  const text = input.replaceAll('\r\n', '\n')
  let previous = '',
    type = '',
    disabled = false,
    index = 0
  let lineStart = true,
    directive = false
  const output = []
  while (index < text.length) {
    const start = index
    while (index < text.length && /\s/.test(text[index])) index++
    const gap = text.slice(start, index)
    if (index === text.length) {
      output.push(gap)
      break
    }
    // Read through directives token by token. A multiline raw string or block
    // comment can outlive the physical line on which the directive starts.
    const newLine = start === 0 || gap.includes('\n')
    if (newLine && !(previous === '\\' && gap.match(/\n/g)?.length === 1)) {
      lineStart = true
      directive = false
    }
    if (lineStart && (text[index] === '#' || text.startsWith('%:', index))) directive = true
    const [kind, end] = nextToken(text, index)
    const value = text.slice(index, end)
    if (gap && (newLine || directive || disabled || needsSpace(type, previous, kind, value))) output.push(gap)
    output.push(value)
    if (kind === 'comment') {
      const toggle = value.match(/^\/[/*]\s*clang-format\s+(on|off)\b/)
      if (toggle) disabled = toggle[1] === 'off'
    } else lineStart = false
    type = kind
    previous = value
    index = end
  }
  return output.join('')
}

export function formatCpp(format, source, lang, tab) {
  const style = {
    BasedOnStyle: 'LLVM',
    IndentWidth: tab,
    ContinuationIndentWidth: tab,
    ColumnLimit: 96,
    SortIncludes: 'Never',
    ReflowComments: 'Never',
    SkipMacroDefinitionBody: true,
    SpaceBeforeParens: 'Never',
    AllowShortFunctionsOnASingleLine: 'Empty',
    AllowShortIfStatementsOnASingleLine: 'Never',
  }
  return compactCpp(format(source, 'main.' + lang, JSON.stringify(style)))
}
