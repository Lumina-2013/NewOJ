<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { EditorView, keymap } from '@codemirror/view'
import { guides } from './guides'
import { basicSetup } from 'codemirror'
import { EditorState, Compartment } from '@codemirror/state'
import { indentWithTab, isolateHistory, undo, redo } from '@codemirror/commands'
import { cpp } from '@codemirror/lang-cpp'
import { HighlightStyle, syntaxHighlighting, indentUnit } from '@codemirror/language'
import { autocompletion, closeCompletion, acceptCompletion } from '@codemirror/autocomplete'
import { smartComplete } from './complete.js'
import { tags as t } from '@lezer/highlight'

const props = defineProps(['modelValue', 'settings', 'language'])
const emit = defineEmits(['update:modelValue', 'position', 'run', 'save', 'format'])
const container = ref()
const dynamic = new Compartment()
let view
function goTo(lineNumber, col = 1) {
  const line = view.state.doc.line(Math.min(view.state.doc.lines, Math.max(1, lineNumber)))
  const anchor = Math.min(line.to, line.from + Math.max(0, col - 1))
  view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) })
  view.focus()
}
function replace(text) {
  const state = view.state
  const pos = state.selection.main.head
  const line = state.doc.lineAt(pos)
  view.dispatch({
    changes: { from: 0, to: state.doc.length, insert: text },
    annotations: isolateHistory.of('full'),
    userEvent: 'input.format',
  })
  goTo(line.number, pos - line.from + 1)
}
defineExpose({
  goTo,
  replace,
  undo: () => {
    undo(view)
    view.focus()
  },
  redo: () => {
    redo(view)
    view.focus()
  },
})
const colors = HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.controlKeyword, t.namespace], color: 'var(--purple)' },
  { tag: [t.typeName, t.standard(t.typeName), t.className], color: 'var(--blue)' },
  {
    tag: [t.function(t.variableName), t.function(t.propertyName), t.definition(t.function(t.variableName))],
    color: 'var(--func)',
  },
  { tag: [t.number, t.bool, t.constant(t.name)], color: 'var(--number)' },
  { tag: [t.string, t.character, t.special(t.string)], color: 'var(--string)' },
  { tag: [t.meta, t.processingInstruction, t.macroName], color: 'var(--rose)' },
  { tag: [t.lineComment, t.blockComment, t.comment], color: 'var(--comment)' },
  { tag: [t.operator], color: 'var(--rose)' },
  { tag: [t.variableName, t.propertyName, t.punctuation], color: 'var(--code)' },
])
const complete = smartComplete(props.language)
function config() {
  const { tab, wrap, dark } = props.settings
  return [
    indentUnit.of(' '.repeat(tab)),
    EditorState.tabSize.of(tab),
    autocompletion({
      override: props.settings.complete ? [complete] : [],
      activateOnTyping: props.settings.complete,
      activateOnTypingDelay: 90,
      maxRenderedOptions: 36,
    }),
    wrap ? EditorView.lineWrapping : [],
    EditorView.theme({}, { dark }),
  ]
}
onMounted(() => {
  view = new EditorView({
    parent: container.value,
    doc: props.modelValue,
    extensions: [
      keymap.of([
        {
          key: 'Mod-Enter',
          run: () => {
            emit('run')
            return true
          },
        },
        {
          key: 'Mod-s',
          run: () => {
            emit('save')
            return true
          },
        },
        {
          key: 'Alt-Shift-f',
          run: () => {
            emit('format')
            return true
          },
        },
        { key: 'Tab', run: acceptCompletion },
      ]),
      basicSetup,
      guides,
      cpp(),
      syntaxHighlighting(colors),
      keymap.of([indentWithTab]),
      dynamic.of(config()),
      // CodeMirror draws the selection behind the lines. An opaque current row hides its end.
      EditorView.editorAttributes.of((v) =>
        v.state.selection.ranges.some((range) => !range.empty) ? { class: 'has-selection' } : {}
      ),
      EditorView.contentAttributes.of({ 'aria-label': '代码编辑器', spellcheck: 'false' }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) emit('update:modelValue', update.state.doc.toString())
        if (update.selectionSet || update.docChanged) {
          const pos = update.state.selection.main.head,
            line = update.state.doc.lineAt(pos)
          emit('position', [line.number, pos - line.from + 1])
        }
      }),
    ],
  })
})
watch(
  () => props.settings,
  () => {
    if (!props.settings.complete) closeCompletion(view)
    view.dispatch({ effects: dynamic.reconfigure(config()) })
    view.requestMeasure()
  },
  { deep: true }
)
watch(
  () => props.modelValue,
  (val) => {
    if (val !== view.state.doc.toString())
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: val },
        selection: { anchor: 0 },
        annotations: isolateHistory.of('full'),
      })
  }
)
onBeforeUnmount(() => view?.destroy())
</script>
<template>
  <div
    ref="container"
    class="editor"
    :style="{ '--font': settings.font, '--size': settings.size + 'px' }"
  ></div>
</template>
