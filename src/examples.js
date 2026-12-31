export const demo = { cid: 'demo', title: '基础算法练习', state: '示例作业' }
export const examples = [
  [
    '区间求和',
    '给定一个长度为 $n$ 的整数序列 $a_1, a_2, \\ldots, a_n$，接下来有 $m$ 次询问。\n\n每次询问给出两个整数 $l$ 和 $r$，请你求出区间 $[l, r]$ 内所有元素的和。',
    '第一行包含两个整数 $n$ 和 $m$，分别表示序列长度和询问次数。\n\n第二行包含 $n$ 个整数，表示序列中的各个元素。\n\n接下来 $m$ 行，每行包含两个整数 $l$ 和 $r$，表示询问的左右端点。',
    '输出共 $m$ 行，每行一个整数，表示对应询问的区间和。',
    [
      ['5 3\n1 2 3 4 5\n1 3\n2 4\n1 5', '6\n9\n15'],
      ['4 2\n-3 2 6 -1\n2 2\n1 4', '2\n4'],
    ],
    '$1 \\le n,m \\le 10^5$，$1 \\le l \\le r \\le n$，$|a_i| \\le 10^9$。',
  ],
  [
    '两数之和',
    '读入两个整数 $a$ 和 $b$，计算它们的和。',
    '一行两个整数，以空格分隔。',
    '输出一个整数 $a + b$。',
    [
      ['10 20', '30'],
      ['-2 1', '-1'],
    ],
    '$|a|,|b| \\le 10^9$。',
  ],
  [
    '寻找最大值',
    '请找出一个非空整数序列中的最大值和它第一次出现的位置。',
    '第一行一个正整数 $n$。第二行有 $n$ 个整数，位置从 1 开始编号。',
    '输出最大值和位置，用空格分隔。',
    [
      ['5\n3 8 1 8 4', '8 2'],
      ['1\n-7', '-7 1'],
    ],
    '$1 \\le n \\le 10^5$，每个数都在 32 位有符号整数范围内。',
  ],
  [
    '括号匹配',
    '给你一串仅由左右小括号组成的字符串，判断它是否完全匹配。',
    '一行非空字符串。',
    '匹配时输出 `Yes`，否则输出 `No`。',
    [
      ['(())()', 'Yes'],
      [')(', 'No'],
    ],
    '字符串的长度不超过 $10^5$。',
  ],
  [
    '合并有序序列',
    '将两个非递减的整数序列合并为一个非递减序列，保留重复值。',
    '第一行为两个序列的长度 $n,m$。接下来两行分别为两个序列。',
    '在一行中输出合并后的序列，元素用空格分隔。',
    [['3 2\n1 3 5\n2 3', '1 2 3 3 5']],
    '$1 \\le n,m \\le 10^5$，所有元素均在 32 位有符号整数范围内。',
  ],
  [
    '最长不重复子串',
    '给定字符串 $s$，找出所有字符互不相同的最长连续子串的长度。',
    '一行只包含小写英文字母的字符串。',
    '输出一个整数，表示最大长度。',
    [
      ['abccdae', '4'],
      ['aaa', '1'],
    ],
    '$1 \\le |s| \\le 10^5$。',
  ],
].map(([title, description, input, output, pairs, limits], i) => ({
  cid: 'demo',
  pid: String(i),
  title,
  time: '1000 ms',
  memory: '128 MB',
  level: i > 3 ? '中等' : '简单',
  sections: [
    { name: '题目描述', md: description },
    { name: '输入格式', md: input },
    { name: '输出格式', md: output },
    { name: '样例', examples: pairs.map(([input, output]) => ({ input, output })) },
    { name: '数据范围', md: limits },
  ],
}))
export const starter = {
  cpp: `#include <bits/stdc++.h>
using namespace std;

int main() {
    
    return 0;
}`,
  c: `#include <stdio.h>

int main(void) {
    
    return 0;
}`,
}
export const code = `#include <bits/stdc++.h>
using namespace std;

const int N = 100010;
long long s[N];

int main() {
    int n, m;
    cin >> n >> m;

    // 预处理前缀和
    for (int i = 1; i <= n; i++) {
        cin >> s[i];
        s[i] += s[i - 1];
    }

    while (m--) {
        int l, r;
        cin >> l >> r;
        cout << s[r] - s[l - 1] << '\\n';
    }
    return 0;
}`
