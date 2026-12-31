<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import { Tags, ChevronDown, Check } from 'lucide-vue-next'

const props = defineProps({ options: Array, active: Boolean, loading: Boolean })
const value = defineModel({ type: String, default: '' })
const anchor = ref(),
  field = ref(),
  menu = ref(),
  shown = ref(false),
  cursor = ref(-1)
const columns = ref(1)
const filter = ref('')
const displayName = (item) => item.replace(/[\r\n]+/g, ' ')
const inputValue = computed({ get: () => displayName(value.value), set: (name) => (value.value = name) })
const choices = computed(() => [
  '',
  ...props.options.filter((s) => displayName(s).toLowerCase().includes(filter.value.trim().toLowerCase())),
])

// Top-layer popover escapes the sheet's clipping and backdrop filter. Measure
// both edges because the keyboard can take up half of a small viewport.
function place() {
  if (!shown.value) return
  const box = anchor.value.getBoundingClientRect()
  const top = window.visualViewport?.offsetTop || 0
  const bottom = top + (window.visualViewport?.height || innerHeight)
  const above = box.top - top,
    below = bottom - box.bottom
  if (box.bottom < top || box.top > bottom) return close()
  const up = below < 210 && above > below
  columns.value = props.options.length >= 12 && innerWidth >= 560 ? 2 : 1
  const width = Math.min(innerWidth - 24, Math.max(columns.value === 2 ? 466 : 300, box.width))
  Object.assign(menu.value.style, {
    left: Math.min(innerWidth - width - 12, Math.max(12, box.left)) + 'px',
    width: width + 'px',
    maxHeight: Math.max(50, Math.min(380, (up ? above : below) - 16)) + 'px',
    top: up ? 'auto' : box.bottom + 6 + 'px',
    bottom: up ? innerHeight - box.top + 6 + 'px' : 'auto',
  })
}
function outside(e) {
  if (!anchor.value?.contains(e.target)) close()
}
function positionScroll(e) {
  if (e.target !== menu.value) place()
}
function listeners(on) {
  const method = on ? 'addEventListener' : 'removeEventListener'
  document[method]('pointerdown', outside, true)
  document[method]('focusin', outside, true)
  window[method]('resize', place)
  window[method]('scroll', positionScroll, true)
  window.visualViewport?.[method]('resize', place)
}
function close() {
  if (!shown.value) return
  shown.value = false
  listeners(false)
  menu.value?.hidePopover?.()
  cursor.value = -1
}
function open() {
  if (shown.value) return
  filter.value = ''
  shown.value = true
  menu.value.showPopover?.()
  place()
  listeners(true)
  nextTick(() => {
    if (menu.value) menu.value.scrollTop = 0
  })
}
function toggle() {
  if (shown.value) return close()
  field.value.focus({ preventScroll: true })
  open()
}
function type(e) {
  if (e.isComposing) return
  open()
  filter.value = e.target.value
  cursor.value = -1
  menu.value.scrollTop = 0
}
function pick(item) {
  value.value = item
  field.value.focus({ preventScroll: true })
  close()
}
function key(e) {
  if (e.isComposing) return
  if (e.key === 'Escape' && shown.value) e.preventDefault()
  if (e.key === 'Escape' || e.key === 'Tab') return close()
  if (e.key === 'Enter') {
    if (shown.value && cursor.value >= 0) pick(choices.value[cursor.value])
    return close()
  }
  const lateral = e.key === 'ArrowLeft' || e.key === 'ArrowRight'
  if (lateral && (columns.value !== 2 || cursor.value < 1 || e.shiftKey || e.ctrlKey)) return
  if (!lateral && !['ArrowDown', 'ArrowUp', 'PageUp', 'PageDown'].includes(e.key)) return
  e.preventDefault()
  open()
  const rows = e.key.startsWith('Page') ? Math.max(1, Math.floor(menu.value.clientHeight / 39) - 1) : 1
  const step = lateral || (cursor.value < 1 && rows === 1) ? 1 : rows * columns.value
  const forward = e.key.endsWith('Down') || e.key === 'ArrowRight'
  cursor.value = Math.max(0, Math.min(choices.value.length - 1, cursor.value + (forward ? step : -step)))
  nextTick(() => menu.value?.children[cursor.value]?.scrollIntoView({ block: 'nearest' }))
}
watch(() => props.active, close)
watch(choices, () => {
  cursor.value = -1
  if (shown.value) nextTick(place)
})
onBeforeUnmount(close)
</script>
<template>
  <div ref="anchor" class="find type-query">
    <Tags /><input
      ref="field"
      v-model="inputValue"
      type="search"
      maxlength="80"
      autocomplete="off"
      role="combobox"
      aria-label="题目类型"
      aria-controls="type-options"
      :aria-expanded="shown"
      :aria-activedescendant="cursor >= 0 ? 'type-' + cursor : undefined"
      placeholder="题目类型"
      @focus="open"
      @click="open"
      @input="type"
      @compositionend="type"
      @keydown="key"
    />
    <button type="button" title="展开题目类型" @mousedown.prevent @click="toggle">
      <ChevronDown />
    </button>
    <div
      id="type-options"
      ref="menu"
      popover="manual"
      role="listbox"
      aria-label="可选类型"
      class="type-options"
      :class="{ wide: columns === 2 }"
      :hidden="!shown"
    >
      <button
        v-for="(item, i) of choices"
        :id="'type-' + i"
        :key="item"
        role="option"
        type="button"
        tabindex="-1"
        :aria-selected="value === item"
        :class="{ pointed: cursor === i }"
        @mousedown.prevent
        @click="pick(item)"
      >
        <template v-if="i">{{ displayName(item) }}<Check v-if="value === item" /></template>
        <template v-else
          >全部类型<span>{{
            loading
              ? '正在同步…'
              : filter.trim()
                ? '匹配 ' + (choices.length - 1) + ' 项'
                : options.length + ' 项'
          }}</span></template
        >
      </button>
      <small v-if="choices.length === 1">{{
        options.length ? '可直接输入关键词搜索' : '可输入分类关键词'
      }}</small>
    </div>
  </div>
</template>
<style scoped>
.type-query > button {
  height: 32px;
  flex: none;
  width: 25px;
  color: var(--muted);
}
.type-options {
  position: fixed;
  inset: auto;
  margin: 0;
  z-index: 30;
  background: var(--surface);
  color: var(--body);
  border: 1px solid var(--rule);
  border-radius: 14px;
  box-shadow: 0 12px 44px #082d5024;
  padding: 5px;
  overflow: auto;
  overscroll-behavior: contain;
  touch-action: pan-y;
  scrollbar-gutter: stable;
}
.type-options.wide:not([hidden]) {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1px 4px;
}
.type-options button:first-child,
.type-options small {
  grid-column: 1/-1;
}
.type-options button:first-child {
  border-bottom: 1px solid var(--rule);
  margin-bottom: 3px;
}
.type-options button span {
  color: var(--muted);
  font-size: 12px;
  font-weight: 400;
}
.type-options button,
.type-options small {
  display: flex;
  width: 100%;
  justify-content: space-between;
  border-radius: 8px;
  text-align: left;
  padding: 9px 12px;
  white-space: normal;
  overflow-wrap: anywhere;
  font-size: 14px;
  min-height: 37px;
}
.type-options button[aria-selected='true'] {
  color: var(--accent);
  font-weight: 600;
}
.type-options button.pointed,
.type-options button:hover {
  background: var(--tint);
  color: var(--accent);
}
.type-options small {
  font-size: 12px;
  color: var(--muted);
}
</style>
