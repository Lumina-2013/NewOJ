import test from 'node:test'
import assert from 'node:assert/strict'
import { createToolchain } from '@live-codes/clang-wasm/toolchain'
import { createRunner } from '../src/runner.js'
import { code, examples } from '../src/examples.js'

test('区分编译和执行，切换样例复用编译结果，修改代码后重新编译', async (t) => {
  const toolchain = await createToolchain()
  t.after(() => toolchain.dispose())
  const phases = []
  const run = createRunner(toolchain, (phase) => phases.push(phase))
  const [first, second] = examples[0].sections[3].examples
  const a = await run('cpp', code, first.input)
  assert.equal(a.error, '')
  assert.equal(a.out.trim(), first.output)
  assert.deepEqual(phases.splice(0), ['compile', 'run'])
  const b = await run('cpp', code, second.input)
  assert.equal(b.cached, true)
  assert.equal(b.out.trim(), second.output)
  assert.deepEqual(phases.splice(0), ['run'])
  const bad = await run('cpp', 'int main(){ return missing; }', '')
  assert.match(bad.error, /main\.cpp:1:/)
  assert.deepEqual(phases.splice(0), ['compile'])
  const c = await run('c', '#include <stdio.h>\nint main(void){puts("hello");return 0;}', '')
  assert.equal(c.out.trim(), 'hello')
  assert.deepEqual(phases, ['compile', 'run'])
})
