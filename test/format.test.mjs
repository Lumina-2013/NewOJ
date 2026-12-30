import test from 'node:test'
import assert from 'node:assert/strict'
import { format } from '@wasm-fmt/clang-format/node'
import { compactCpp, formatCpp } from '../src/compactCpp.js'

test('实际 clang-format 模块排版为紧凑的 OI 风格，保留缩进和必要空格', () => {
  const text = formatCpp(
    format,
    '#include <bits/stdc++.h>\nusing namespace std;\nint main(){long long sum = 0;for (int i = 1; i <= n; i ++) { sum += i; }cout << sum;return 0;}',
    'cpp',
    4
  )
  assert.match(text, /#include <bits\/stdc\+\+\.h>\nusing namespace std;/)
  assert.match(text, /long long sum=0;/)
  assert.match(text, /\n    for\(int i=1;i<=n;i\+\+\)\{\n        sum\+=i;\n    \}/)
  assert.match(text, /cout<<sum;/)
  assert.equal(formatCpp(format, text, 'cpp', 4), text)
  assert.match(
    formatCpp(format, 'int f(int a, int b){return a + b;}', 'c', 2),
    /int f\(int a,int b\)\{\n  return a\+b;/
  )
})

test('保留预处理行、注释、原始字符串和禁用区间', () => {
  const lines = [
    '#define AREA(a, b) ((a) * \\',
    '    (b))',
    '// clang-format off',
    ' x  =  5;',
    '// clang-format on',
    '/* a + b */',
  ]
  const protectedText = lines.join('\n')
  assert.equal(compactCpp(protectedText), protectedText)
  assert.equal(
    compactCpp('auto s = R"tag(a + b\n  x   y)tag"; // a + b'),
    'auto s=R"tag(a + b\n  x   y)tag"; // a + b'
  )
  assert.equal(compactCpp('cout << "a  +  b" << \' \';'), 'cout<<"a  +  b"<<\' \';')
  assert.equal(compactCpp('auto s = u8"hi \\" x ";'), 'auto s=u8"hi \\" x ";')
})

test('保留宏定义的边界、跨行注释和宏内原始字符串', () => {
  for (const macro of [
    '/* note */ #define N (5 + 1)',
    '#define X /* first\n   a   +   b */ 22',
    '#define MSG R"(one\ntwo    +   three)"',
    '%:define F (x)',
  ]) {
    assert.equal(compactCpp(macro + '\nint ans = 2;'), macro + '\nint ans=2;')
  }
})

test('运算符、数字与相邻词元不合并', () => {
  for (const pair of [
    '+ +',
    '- -',
    '/ *',
    '/ /',
    '& &',
    '< :',
    '> >',
    '- >',
    '1 .2',
    '1e +',
    '22 u',
    'a b',
    '"" suffix',
    '< =',
  ]) {
    assert.equal(compactCpp(pair), pair)
  }
  assert.equal(compactCpp("auto x = 1'000 + 1e-6;"), "auto x=1'000+1e-6;")
  assert.equal(compactCpp('long long n = a + ++b - --c;'), 'long long n=a+ ++b- --c;')
  assert.equal(compactCpp('a -> *b'), 'a-> *b')
  assert.equal(
    compactCpp('vector<vector<int>> a (n, vector<int> (m, 0));'),
    'vector<vector<int>>a(n,vector<int>(m,0));'
  )
})
