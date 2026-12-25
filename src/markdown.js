import MarkdownIt from 'markdown-it'
import { katex } from '@mdit/plugin-katex'
import 'katex/dist/katex.min.css'
import purifier from 'dompurify'
import { combinedSamples } from './samples'
const md = new MarkdownIt({ html: true, breaks: true }).use(katex, {
  throwOnError: false,
  trust: false,
  delimiters: 'all',
  maxSize: 15,
})
export function embeddedSamples(sections) {
  return sections.flatMap((s) => (s.md ? combinedSamples(md.parse(s.md, {})) : []))
}
const allow = [
  'div',
  'span',
  'p',
  'ol',
  'ul',
  'li',
  'blockquote',
  'hr',
  'br',
  'b',
  'strong',
  'em',
  'i',
  's',
  'u',
  'sub',
  'sup',
  'pre',
  'code',
  'table',
  'thead',
  'th',
  'td',
  'tr',
  'tbody',
  'tfoot',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'img',
  'math',
  'mi',
  'mn',
  'mo',
  'mtext',
  'mrow',
  'msup',
  'msub',
  'msubsup',
  'mfrac',
  'msqrt',
  'mover',
  'munder',
  'semantics',
  'annotation',
  'svg',
  'path',
  'line',
]
export function render(source, images = []) {
  const html = purifier.sanitize(md.render(source), {
    ALLOWED_TAGS: allow,
    ALLOWED_ATTR: [
      'class',
      'style',
      'alt',
      'colspan',
      'rowspan',
      'encoding',
      'width',
      'height',
      'aria-hidden',
      'viewBox',
      'd',
      'preserveAspectRatio',
      'src',
    ],
    RETURN_DOM_FRAGMENT: true,
  })
  for (const node of html.querySelectorAll('*')) {
    if (!node.closest('.katex,.katex-display')) {
      node.removeAttribute('style')
      node.removeAttribute('class')
    }
    if (
      node.hasAttribute('style') &&
      !/^(?:(?:height|width|border-bottom-width|top|vertical-align|margin-(?:right|left)|padding-left|min-width|position):\s*(?:relative|absolute|-?[\d.]+(?:em|px|%)?);?\s*)+$/.test(
        node.getAttribute('style')
      )
    )
      node.removeAttribute('style')
    if (node.matches('img')) {
      const url = images[node.getAttribute('src')?.match(/^oj-image-(\d+)$/)?.[1]]
      if (url?.startsWith('data:image/')) node.src = url
      else node.replaceWith(document.createTextNode(node.alt || '[图片未载入]'))
    }
  }
  const box = document.createElement('div')
  box.append(html)
  return box.innerHTML
}
