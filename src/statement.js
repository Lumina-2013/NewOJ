function fenced(value = '') {
  let width = 3
  for (const [run] of value.matchAll(/`+/g)) width = Math.max(width, run.length + 1)
  const fence = '`'.repeat(width)
  return fence + 'text\n' + value + (value.endsWith('\n') ? '' : '\n') + fence
}

// Use the original sections. The editable console cases and rendered KaTeX are separate.
export function statementMarkdown(problem, label) {
  const { title, level, time, memory, sections, images = [] } = problem
  const limits = [level, time && '时间限制 ' + time, memory && '内存限制 ' + memory]
  const blocks = ['# ' + label + '. ' + title, limits.filter(Boolean).join(' · ')]
  const references = new Map()
  function withImages(md) {
    return md
      .replace(/(!\[[^\]\n]*\])\(oj-image-(\d+)(?:\s+"[^"]*")?\)/g, (_, alt, id) => {
        const url = images[id]
        if (!url?.startsWith('data:image/')) return alt.slice(1) + '（图片未载入）'
        const key = 'newoj-image-' + id
        references.set(key, '[' + key + ']: ' + url)
        return alt + '[' + key + ']'
      })
      .replace(
        /(<img\b[^>]*?\bsrc\s*=\s*["'])oj-image-(\d+)(?=["'])/gi,
        (_, start, id) => start + (images[id]?.startsWith('data:image/') ? images[id] : '')
      )
  }
  let index = 0
  for (const section of sections) {
    if (section.examples) {
      for (const sample of section.examples) {
        blocks.push('## 样例 ' + ++index, '### 输入', fenced(sample.input), '### 输出', fenced(sample.output))
      }
    } else {
      if (section.name) blocks.push('## ' + section.name)
      if (section.md) blocks.push(withImages(section.md))
    }
  }
  return [...blocks, ...references.values()].filter(Boolean).join('\n\n') + '\n'
}
