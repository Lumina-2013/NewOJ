import test from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import { examples } from '../src/examples.js'
import { statementMarkdown } from '../src/statement.js'

test('Markdown 题面包含原始公式和所有样例，并保留章节顺序', () => {
  const problem = examples[0]
  const md = statementMarkdown(problem, 'A')
  assert.ok(md.startsWith('# A. 区间求和\n\n简单 · 时间限制 1000 ms · 内存限制 128 MB'))
  assert.ok(md.includes(problem.sections[0].md))
  assert.deepEqual(md.match(/^## .+$/gm), [
    '## 题目描述',
    '## 输入格式',
    '## 输出格式',
    '## 样例 1',
    '## 样例 2',
    '## 数据范围',
  ])
  const tokens = new MarkdownIt().parse(md, {})
  const samples = tokens.filter((t) => t.type === 'fence').map((t) => t.content)
  assert.deepEqual(
    samples,
    problem.sections[3].examples.flatMap((s) => [s.input + '\n', s.output + '\n'])
  )
})

test('保留内联样例和题图，不重复添加用于运行的样例', () => {
  const image = 'data:image/png;base64,QQ=='
  const section = '![图一](oj-image-0)\n\n![图二](oj-image-1)\n\n<img src="oj-image-0">\n\n```\n42\n```'
  const md = statementMarkdown(
    {
      title: '测试',
      sections: [{ md: section }],
      images: [image, null],
      examples: [{ input: '42', output: '不可重复' }],
      source: '用户草稿',
    },
    'B'
  )
  assert.ok(md.includes('![图一][newoj-image-0]'))
  assert.ok(md.includes('[newoj-image-0]: ' + image))
  assert.ok(md.includes('<img src="' + image + '">'))
  assert.ok(md.includes('图片未载入'))
  assert.equal(md.match(/42/g).length, 1)
  assert.doesNotMatch(md, /不可重复|用户草稿|undefined|时间限制/)
})

test('含反引号、缩进或空输出的样例仍能解析为独立代码块', () => {
  const input = '  one\n````\ntwo\n'
  const md = statementMarkdown({ title: '测试', sections: [{ examples: [{ input, output: '' }] }] }, 'C')
  const tokens = new MarkdownIt().parse(md, {})
  assert.deepEqual(
    tokens.filter((t) => t.type === 'fence').map((t) => t.content),
    [input, '\n']
  )
})
