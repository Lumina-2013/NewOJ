import { syntaxTree } from '@codemirror/language'
import { snippetCompletion } from '@codemirror/autocomplete'

const words = (s, type, detail) => s.split(' ').map((label) => ({ label, type, detail }))
const keywords = words(
  'int char long short float double void const return for if else while do switch case break continue struct unsigned signed static sizeof enum union typedef extern inline volatile default',
  'keyword'
)
const cFunctions = words(
  'printf scanf puts getchar putchar strlen memset memcpy malloc free strcpy strcmp sprintf fgets fread abs sqrt pow fopen freopen fclose',
  'function',
  'C'
)
const std = [
  ...words(
    'cin cout cerr endl ios string vector array deque list map set multimap unordered_map unordered_set multiset priority_queue queue stack pair tuple bitset greater less size_t',
    'class',
    'std'
  ),
  ...words(
    'make_pair make_tuple lower_bound upper_bound binary_search sort stable_sort reverse unique fill find count iota accumulate next_permutation min max min_element max_element swap begin end move getline gcd lcm abs sqrt pow',
    'function',
    'std'
  ),
]
const control = [
  ['for', 'for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n\t${}\n}', '计数循环'],
  ['if', 'if (${condition}) {\n\t${}\n}', '条件判断'],
  ['while', 'while (${condition}) {\n\t${}\n}', '条件循环'],
  ['main', 'int main() {\n\t${}\n\treturn 0;\n}', '程序入口'],
]
const headers = 'stdio.h stdlib.h math.h limits.h string.h stdint.h stdbool.h assert.h time.h'
const cppHeaders =
  'bits/stdc++.h iostream algorithm vector map set string array cmath cstdio cstdlib cstring queue stack numeric utility limits functional tuple iomanip sstream bitset cstdint climits unordered_map unordered_set random iterator deque list cassert'
const includes = (s) => words(s, 'namespace', '头文件')
const collections = {
  vector: 'push_back emplace_back pop_back back front at reserve capacity insert erase resize assign data',
  array: 'front back at data fill',
  string:
    'substr find rfind append replace compare c_str data length push_back pop_back front back at insert erase resize reserve',
  deque: 'push_front pop_front push_back pop_back front back at insert erase resize',
  list: 'push_front pop_front push_back pop_back front back insert erase remove sort reverse unique',
  stack: 'push pop top emplace',
  queue: 'push pop front back emplace',
  priority_queue: 'push pop top emplace',
  set: 'insert erase find count lower_bound upper_bound equal_range emplace',
  unordered_set: 'insert erase find count emplace reserve',
}
const noArgs = new Set(
  'empty size begin end rbegin rend top front back pop pop_back pop_front clear capacity c_str data length'.split(
    ' '
  )
)
function methods(type) {
  if (type === 'pair') return words('first second', 'property', 'pair')
  const key = { multiset: 'set', map: 'set', multimap: 'set', unordered_map: 'unordered_set' }[type] || type
  if (!Object.hasOwn(collections, key)) return []
  const names =
    collections[key] +
    ' size empty swap' +
    (/^(stack|queue|priority_queue)$/.test(type)
      ? ''
      : ' begin end rbegin rend' + (type === 'array' ? '' : ' clear'))
  return words(names, 'method', type).filter(
    (o) => !key.startsWith('unordered') || !/^(rbegin|rend)$/.test(o.label)
  )
}

// Collect declarations from the editor's incremental C++ tree. Skip sibling scopes and initializers.
function symbols(state, pos) {
  const vars = new Map(),
    fields = new Map()
  const text = (n) => state.sliceDoc(n.from, n.to)
  function declaration(n, table) {
    for (let child = n.firstChild; child; child = child.nextSibling) {
      let name = child
      while (name && /Declarator$/.test(name.name)) name = name.firstChild
      while (name && ['*', '&', '&&'].includes(name.name)) name = name.nextSibling
      if (!name || !['Identifier', 'FieldIdentifier'].includes(name.name) || name.to >= pos) continue
      const label = text(name)
      const fn = child.name === 'FunctionDeclarator'
      const detail = state
        .sliceDoc(n.from, Math.min(n.from + 75, child.from))
        .split(/,(?![^<]*>)/)[0]
        .trim()
      table.set(label, {
        label,
        detail: fn ? text(child).slice(0, 62) : detail,
        type: fn ? 'function' : table === vars ? 'variable' : 'property',
        boost: 24,
      })
    }
  }
  syntaxTree(state).iterate({
    to: pos,
    enter(ref) {
      if (ref.to < pos && /^(CompoundStatement|ForStatement|WhileStatement|IfStatement)$/.test(ref.name))
        return false
      if (ref.name === 'FunctionDefinition') {
        declaration(ref.node, vars)
        if (ref.to < pos) return false
      }
      if (ref.name === 'StructSpecifier' || ref.name === 'ClassSpecifier') {
        const id = ref.node.getChild('TypeIdentifier')
        if (!id) return
        const label = text(id)
        const members = new Map()
        fields.set(label, members)
        vars.set(label, { label, type: 'class', boost: 18 })
        for (const field of ref.node.getChild('FieldDeclarationList')?.getChildren('FieldDeclaration') || [])
          declaration(field, members)
        return false
      }
      if (['Declaration', 'ParameterDeclaration'].includes(ref.name)) {
        declaration(ref.node, vars)
        return false
      }
    },
  })
  return { vars, fields }
}

export function smartComplete(language) {
  const cpp = language === 'cpp'
  const snippets = control.map(([label, template, detail]) =>
    snippetCompletion(template, { label, detail, type: 'snippet', boost: 8 })
  )
  const base = [
    ...keywords,
    ...cFunctions,
    ...(cpp
      ? [
          ...std,
          ...words(
            'bool true false auto nullptr constexpr std using namespace class template typename public private protected new delete operator friend virtual override this',
            'keyword'
          ),
        ]
      : []),
    ...snippets,
  ]
  const files = includes(cpp ? cppHeaders + ' ' + headers : headers)
  return (ctx) => {
    const { pos, state } = ctx
    const line = state.doc.lineAt(pos)
    const prefix = state.sliceDoc(line.from, pos)
    const suffix = state.sliceDoc(pos, line.to)
    const include = prefix.match(/^\s*#\s*include\s*<([\w./]*)$/)
    const node = syntaxTree(state).resolveInner(pos, -1)
    if (/Comment/.test(node.name)) return null
    if (include)
      return {
        from: pos - include[1].length,
        options: files.map((o) => ({ ...o, apply: o.label + (suffix.startsWith('>') ? '' : '>') })),
        validFor: /^[\w./]*$/,
      }
    for (let n = node; n; n = n.parent) if (/Comment|String|CharLiteral|RawString/.test(n.name)) return null
    const token = prefix.match(/[a-zA-Z_]\w*$/)?.[0] || ''
    const from = pos - token.length
    const before = prefix.slice(0, prefix.length - token.length)
    const member = before.match(/([a-zA-Z_]\w*)\s*(\.|->|::)\s*$/)
    if (!ctx.explicit && !token && !member) return null
    if (!ctx.explicit && token.length === 1 && !member) return null
    if (/\d$/.test(before)) return null
    const { vars, fields } = symbols(state, from)
    let options
    if (member) {
      if (member[2] === '::' && member[1] === 'std' && cpp) options = std
      else {
        const detail = vars.get(member[1])?.detail || ''
        const type = detail
          .replace(/\b(?:const|struct|class|static|volatile)\b|std::/g, '')
          .trim()
          .match(/^\w+/)?.[0]
        options = fields.has(type) ? [...fields.get(type).values()] : cpp ? methods(type || '') : []
      }
    } else {
      const unique = new Map(base.map((o) => [o.label, o]))
      for (const [name, option] of vars) unique.set(name, option)
      options = [...unique.values()]
    }
    if (!options.length) return null
    if (!/^\s*\(/.test(suffix))
      options = options.map((o) => {
        if (o.type !== 'method' && o.type !== 'function') return o
        const empty = o.type === 'method' ? noArgs.has(o.label) : /\(\s*\)$/.test(o.detail || '')
        return snippetCompletion(o.label + (empty ? '()' : '(${})'), o)
      })
    return { from, options, validFor: /^\w*$/ }
  }
}
