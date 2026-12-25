import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { cpp } from '@codemirror/lang-cpp'
import { CompletionContext } from '@codemirror/autocomplete'
import { smartComplete } from '../src/complete.js'

function options(code, language = 'cpp') {
  const state = EditorState.create({ doc: code, extensions: [cpp()] })
  return smartComplete(language)(new CompletionContext(state, code.length, false))?.options || []
}
const labels = (code, language) => options(code, language).map((o) => o.label)
test('C++ 容器、成员、命名空间及头文件补全', () => {
  const vector = labels('int main(){ std::vector<int> scores; scores.')
  assert.ok(vector.includes('push_back'))
  assert.ok(!vector.includes('substr'))
  assert.ok(labels('string words; int main(){ words.su').includes('substr'))
  assert.deepEqual(labels('struct Pos{int row,col;}; int main(){Pos p; p.'), ['row', 'col'])
  assert.ok(labels('std::').includes('sort'))
  assert.ok(labels('#include <vec').includes('vector'))
})
test('局部作用域、形参和函数优先，忽略其他函数的变量', () => {
  const list = options('void solve(){int hidden;} int run(int limit){ int score=0; sco')
  for (const name of ['limit', 'solve', 'score']) assert.ok(list.some((x) => x.label === name && x.boost > 0))
  assert.ok(!list.some((x) => x.label === 'hidden'))
})
test('注释、字符串和 C 语言不出现无关补全', () => {
  assert.deepEqual(labels('// word'), [])
  assert.deepEqual(labels('int main(){puts("abc'), [])
  assert.ok(!labels('ve', 'c').includes('vector'))
  assert.ok(labels('pr', 'c').includes('printf'))
})
