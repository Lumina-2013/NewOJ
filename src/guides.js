import { Decoration, ViewPlugin } from '@codemirror/view'
import { RangeSetBuilder } from '@codemirror/state'

function build(view) {
  const { doc, tabSize } = view.state
  const builder = new RangeSetBuilder()
  for (const { from, to } of view.visibleRanges) {
    let n = doc.lineAt(from).number
    const end = doc.lineAt(to).number
    for (; n <= end; n++) {
      const line = doc.line(n)
      const depth = line.text.match(/^[ \t]*/)[0].replace(/\t/g, ' '.repeat(tabSize)).length
      if (depth < tabSize) continue
      builder.add(
        line.from,
        line.from,
        Decoration.line({
          attributes: {
            class: 'indented',
            style: '--indent:' + tabSize + 'ch;--guide-width:' + depth + 'ch',
          },
        })
      )
    }
  }
  return builder.finish()
}
export const guides = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.decorations = build(view)
    }
    update(update) {
      if (update.docChanged || update.viewportChanged || update.startState.tabSize !== update.state.tabSize)
        this.decorations = build(update.view)
    }
  },
  { decorations: (x) => x.decorations }
)
