<script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import {
  Plus,
  Globe,
  Pencil,
  Trash2,
  ScrollText,
  ShieldAlert,
  SquareTerminal,
  ArrowLeft,
  Check,
  FolderOpen,
  Upload,
  LoaderCircle,
  ChevronDown,
  CircleAlert,
} from 'lucide-vue-next'

const props = defineProps(['desktop'])

const kinds = [
  {
    value: 'powershell',
    label: 'PowerShell',
    ext: '.ps1',
    sample:
      '# 长期在后台运行：每 30 秒输出一次心跳\nwhile ($true) {\n  Write-Output "心跳 $(Get-Date -Format \'HH:mm:ss\')"\n  Start-Sleep -Seconds 30\n}',
  },
  {
    value: 'node',
    label: 'Node.js',
    ext: '.js',
    sample:
      "// 长期在后台运行：每 30 秒输出一次心跳\nconsole.log('脚本已启动')\nsetInterval(() => console.log('心跳', new Date().toLocaleTimeString()), 30000)",
  },
  {
    value: 'batch',
    label: '批处理',
    ext: '.cmd',
    sample:
      '@echo off\r\n:loop\r\necho 心跳 %TIME%\r\npowershell.exe -NoProfile -NonInteractive -Command "Start-Sleep -Seconds 30"\r\ngoto loop',
  },
  {
    value: 'python',
    label: 'Python',
    ext: '.py',
    sample:
      "import time\n\n# 长期在后台运行：每 30 秒输出一次心跳\nprint('脚本已启动')\nwhile True:\n    print(time.strftime('心跳 %H:%M:%S'))\n    time.sleep(30)",
  },
]

const scripts = ref([])
const now = ref(Date.now())
const mode = ref('list')
const expanded = ref('')
const confirmId = ref('')
const error = ref('')
const saving = ref(false)
const loading = ref(true)
const dragging = ref(false)
const draft = reactive({ id: '', name: '', kind: 'node', code: '', enabled: false })
const updating = ref(false)
const panel = ref()
const readError = ref('')
let request = 0
let poll
watch(mode, async () => {
  confirmId.value = ''
  error.value = ''
  await nextTick()
  panel.value?.closest('.pref-body')?.scrollTo(0, 0)
})

function kindFromName(name) {
  const ext = String(name || '')
    .toLowerCase()
    .split('.')
    .pop()
  if (ext === 'ps1') return 'powershell'
  if (ext === 'js' || ext === 'mjs' || ext === 'cjs') return 'node'
  if (ext === 'cmd' || ext === 'bat') return 'batch'
  if (ext === 'py') return 'python'
  return ''
}

function sampleFor(value) {
  return kinds.find((k) => k.value === value)?.sample || ''
}
function labelFor(value) {
  return kinds.find((k) => k.value === value)?.label || value
}
function extFor(value) {
  return kinds.find((k) => k.value === value)?.ext || ''
}
function duration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return s + ' 秒'
  const m = Math.floor(s / 60)
  if (m < 60) return m + ' 分钟'
  const h = Math.floor(m / 60)
  if (h < 24) return h + ' 小时 ' + (m % 60) + ' 分钟'
  return Math.floor(h / 24) + ' 天 ' + (h % 24) + ' 小时'
}
function stateOf(script) {
  if (!script.enabled) return 'off'
  const state = script.status?.state
  if (state === 'running') return 'running'
  if (state === 'error' || state === 'exited') return 'error'
  if (state === 'starting' || state === 'restarting' || state === 'stopping') return 'pending'
  return 'stopped'
}
function statusText(script) {
  if (!script.enabled) return '已停用'
  const st = script.status || {}
  if (st.state === 'running') {
    let text = '运行中'
    if (st.started) text += ' · 已运行 ' + duration(now.value - st.started)
    if (st.browser) text += ' · 后台页面'
    else if (st.pid) text += ' · PID ' + st.pid
    if (st.restarts > 0) text += ' · 已自动重启 ' + st.restarts + ' 次'
    return text
  }
  if (st.state === 'starting') return '正在启动…'
  if (st.state === 'stopping') return '正在停止…'
  if (st.state === 'restarting') return (st.error ? st.error + ' · ' : '') + '稍后自动重启'
  if (st.state === 'exited') return '进程已退出，稍后自动重启'
  if (st.state === 'error') return st.error || '启动失败，稍后自动重试'
  return '已停止'
}

async function load() {
  const id = ++request
  try {
    const res = await props.desktop.listScripts()
    if (id !== request) return
    if (!res?.ok) throw Error(res?.error || '读取脚本列表失败。')
    scripts.value = res.scripts
    readError.value = ''
  } catch (e) {
    if (id === request) readError.value = e.message || '读取脚本列表失败。'
  } finally {
    if (id === request) loading.value = false
  }
}

function newScript() {
  error.value = ''
  const kind = 'node'
  Object.assign(draft, {
    id: '',
    name: '',
    kind,
    code: sampleFor(kind),
    enabled: false,
  })
  mode.value = 'edit'
}

async function edit(script) {
  error.value = ''
  try {
    const res = await props.desktop.getScript(script.id)
    if (!res?.ok) {
      error.value = res?.error || '无法读取脚本。'
      return
    }
    Object.assign(draft, {
      id: res.script.id,
      name: res.script.name,
      kind: res.script.kind,
      code: res.script.code,
      enabled: res.script.enabled,
    })
    mode.value = 'edit'
  } catch {
    error.value = '无法读取脚本。'
  }
}

function changeKind(event) {
  const next = event.target.value
  if (next === draft.kind) return
  if (draft.code === sampleFor(draft.kind)) draft.code = sampleFor(next)
  draft.kind = next
}

async function importNew() {
  error.value = ''
  try {
    const res = await props.desktop.importScript()
    if (!res) return
    if (res.error) {
      error.value = res.error
      return
    }
    Object.assign(draft, {
      id: '',
      name: res.name || '',
      kind: kinds.some((k) => k.value === res.kind) ? res.kind : 'node',
      code: res.content || '',
      enabled: false,
    })
    mode.value = 'edit'
  } catch {
    error.value = '无法读取所选文件。'
  }
}

function onDragLeave(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) dragging.value = false
}

async function onDrop(event) {
  dragging.value = false
  error.value = ''
  const files = [...(event.dataTransfer?.files || [])]
  const file = files.find((f) => /\.(ps1|js|mjs|cjs|cmd|bat|py|txt)$/i.test(f.name)) || files[0]
  if (!file) return
  if (!/\.(ps1|js|mjs|cjs|cmd|bat|py|txt)$/i.test(file.name)) {
    error.value = '请选择脚本文件。'
    return
  }
  if (file.size > 1_000_000) {
    error.value = '文件超过 1 MB，无法导入。'
    return
  }
  try {
    const buffer = await file.arrayBuffer()
    let content
    try {
      content = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
    } catch {
      try {
        content = new TextDecoder('gbk').decode(buffer)
      } catch {
        content = new TextDecoder().decode(buffer)
      }
    }
    const kind = kindFromName(file.name)
    const titleMatch = content.match(/\/\/\s*@name\s+([^\r\n]+)/)
    Object.assign(draft, {
      id: '',
      name: (titleMatch?.[1] || file.name.replace(/\.[^.]+$/, '')).trim().slice(0, 60),
      kind: kind || 'node',
      code: content.replace(/^\uFEFF/, ''),
      enabled: false,
    })
    mode.value = 'edit'
  } catch {
    error.value = '无法读取所选文件。'
  }
}

async function showPage(script) {
  error.value = ''
  try {
    const result = await props.desktop.openScriptPage(script.id)
    if (!result.ok) error.value = result.error || '无法打开脚本页面'
  } catch {
    error.value = '请更新 NewOJ 桌面版后重试'
  }
}
async function importFile() {
  error.value = ''
  try {
    const res = await props.desktop.importScript()
    if (!res) return
    if (res.error) {
      error.value = res.error
      return
    }
    if (res.kind && kinds.some((k) => k.value === res.kind)) draft.kind = res.kind
    draft.enabled = false
    draft.code = res.content
    if (res.name && !draft.name.trim()) draft.name = res.name
  } catch {
    error.value = '无法读取所选文件。'
  }
}

async function save() {
  if (saving.value) return
  error.value = ''
  if (!draft.name.trim()) {
    error.value = '请填写脚本名称。'
    return
  }
  if (!draft.code.trim()) {
    error.value = '请输入脚本内容。'
    return
  }
  saving.value = true
  try {
    const res = await props.desktop.saveScript({
      id: draft.id || undefined,
      name: draft.name.trim(),
      kind: draft.kind,
      code: draft.code,
      enabled: draft.enabled,
    })
    if (!res?.ok) {
      error.value = res?.error || '保存失败。'
      return
    }
    mode.value = 'list'
    expanded.value = ''
    await load()
  } catch {
    error.value = '保存失败。'
  } finally {
    saving.value = false
  }
}

async function update(action) {
  if (updating.value) return
  error.value = ''
  updating.value = true
  try {
    const result = await action()
    if (!result?.ok) error.value = result?.error || '操作失败，请重试。'
    await load()
  } catch {
    error.value = '桌面服务没有响应，请重试。'
  } finally {
    updating.value = false
  }
}
function toggle(script) {
  confirmId.value = ''
  return update(() => props.desktop.toggleScript(script.id, !script.enabled))
}

function remove(script) {
  if (confirmId.value !== script.id) {
    confirmId.value = script.id
    return
  }
  confirmId.value = ''
  if (expanded.value === script.id) expanded.value = ''
  return update(() => props.desktop.deleteScript(script.id))
}

function toggleLog(script) {
  confirmId.value = ''
  expanded.value = expanded.value === script.id ? '' : script.id
  if (expanded.value) load()
}

const empty = computed(() => !loading.value && !scripts.value.length)
const draftUserscript = computed(
  () => draft.kind === 'node' && /\/\/\s*==UserScript==/.test(draft.code.slice(0, 8192))
)

onMounted(() => {
  load()
  poll = setInterval(() => {
    if (mode.value !== 'list' || document.hidden || updating.value || saving.value) return
    now.value = Date.now()
    load()
  }, 1200)
})
onBeforeUnmount(() => clearInterval(poll))
</script>

<template>
  <div
    ref="panel"
    class="script-settings"
    :class="{ dragging }"
    @dragenter.prevent.stop="dragging = true"
    @dragover.prevent.stop="dragging = true"
    @dragleave.stop="onDragLeave"
    @drop.prevent.stop="onDrop"
  >
    <div v-if="dragging" class="script-drop"><Upload />松开以导入脚本文件</div>
    <template v-if="mode === 'list'">
      <div class="script-top">
        <div class="script-lead">
          <h3>全局脚本</h3>
          <p v-if="!readError">
            {{ scripts.filter((s) => s.enabled).length }} / {{ scripts.length }} 已启用 · 随 NewOJ 启动
          </p>
        </div>
        <div class="script-top-actions" v-if="!readError">
          <button class="quiet script-import" @click="importNew"><Upload />导入脚本</button>
          <button class="primary script-add" @click="newScript"><Plus />新建脚本</button>
        </div>
      </div>
      <p class="script-warn">
        <ShieldAlert /><span
          >脚本使用你的 Windows 权限，可读写文件、访问网络和启动程序。请仅启用可信脚本。</span
        >
      </p>
      <p v-if="error" class="script-error" role="alert"><CircleAlert />{{ error }}</p>

      <p v-if="readError" class="script-error" role="alert"><CircleAlert />{{ readError }}</p>
      <div v-else-if="loading" class="script-loading"><LoaderCircle class="spin" />正在读取脚本…</div>
      <div v-else-if="empty" class="script-empty-card">
        <div class="script-empty-icon"><SquareTerminal /></div>
        <strong>还没有全局脚本</strong>
        <span>将文件拖到这里，或从上方新建。支持 JavaScript、PowerShell、Python 和批处理。</span>
      </div>
      <div v-else class="script-list">
        <section
          v-for="script in scripts"
          :key="script.id"
          class="script-card"
          :class="[stateOf(script), { open: expanded === script.id }]"
        >
          <div class="script-row">
            <span class="script-dot" :class="stateOf(script)"></span>
            <div class="script-info">
              <div class="script-title">
                <strong :title="script.name">{{ script.name }}</strong>
                <span class="script-kind" :class="{ userscript: script.userscript }">{{
                  script.userscript ? '用户脚本' : labelFor(script.kind)
                }}</span>
              </div>
              <small :class="{ 'script-err-text': stateOf(script) === 'error' }">{{
                statusText(script)
              }}</small>
            </div>
            <button
              class="switcher"
              role="switch"
              :aria-label="'启用 ' + script.name"
              :aria-checked="script.enabled"
              :disabled="updating"
              @click="toggle(script)"
            ></button>
          </div>
          <div class="script-actions">
            <button
              v-if="script.userscript && script.enabled"
              class="script-action open-script-page"
              @click="showPage(script)"
            >
              <Globe />打开网页
            </button>
            <button class="script-action" @click="edit(script)" :disabled="updating"><Pencil />编辑</button>
            <button
              class="script-action"
              :class="{ active: expanded === script.id }"
              :aria-expanded="expanded === script.id"
              @click="toggleLog(script)"
            >
              <ScrollText />日志<ChevronDown class="script-chevron" />
            </button>
            <button
              class="script-action danger"
              :class="{ confirming: confirmId === script.id }"
              :disabled="updating"
              @click="remove(script)"
              @blur="confirmId === script.id && (confirmId = '')"
            >
              <Trash2 />{{ confirmId === script.id ? '确认删除' : '删除' }}
            </button>
          </div>
          <pre v-if="expanded === script.id" class="script-log">{{ script.status?.log || '暂无输出' }}</pre>
        </section>
      </div>
    </template>

    <template v-else>
      <div class="script-edit-head">
        <button class="script-back" @click="mode = 'list'"><ArrowLeft />返回列表</button>
        <div class="spacer"></div>
        <span class="script-kind-badge">{{ labelFor(draft.kind) }} {{ extFor(draft.kind) }}</span>
      </div>
      <p class="script-edit-lead">
        {{
          draft.enabled
            ? '保存后立即运行，之后随 NewOJ 启动。请仅启用可信脚本。'
            : '仅保存到本机。选中下方的启用选项后才会运行。'
        }}
      </p>
      <div class="script-fields">
        <label>
          <span>名称</span>
          <input v-model="draft.name" maxlength="60" placeholder="例如：练习计时器" aria-label="脚本名称" />
        </label>
        <label>
          <span>类型</span>
          <select :value="draft.kind" aria-label="脚本类型" @change="changeKind">
            <option v-for="item in kinds" :key="item.value" :value="item.value">
              {{ item.label }}（{{ item.ext }}）
            </option>
          </select>
        </label>
      </div>
      <p v-if="draftUserscript" class="script-userscript-tip">
        <ShieldAlert />启用后点击「打开网页」，在独立窗口中使用脚本。Ctrl+L
        输入匹配网址，可从「脚本菜单」调整选项。
      </p>
      <div class="script-editor-head">
        <span>脚本内容</span>
        <button class="script-action" @click="importFile"><FolderOpen />从文件导入</button>
      </div>
      <textarea
        class="script-editor"
        aria-label="脚本内容"
        spellcheck="false"
        v-model="draft.code"
        @keydown.ctrl.s.prevent.stop="save"
        placeholder="在这里编写要长期后台运行的脚本"
      ></textarea>
      <details class="script-help">
        <summary>运行说明</summary>
        <p>
          工作目录为当前用户主目录，环境变量与当前登录用户一致。PowerShell、批处理和 Python
          使用系统已安装的解释器（Python 需加入 PATH），Node.js 使用 NewOJ
          内置运行时。脚本在独立进程中持续运行，退出后自动重试。
        </p>
      </details>
      <p v-if="error" class="script-error" role="alert"><CircleAlert />{{ error }}</p>
      <div class="script-save-row">
        <label class="script-enable">
          <input type="checkbox" v-model="draft.enabled" />
          <span>随应用启动</span>
        </label>
        <div class="spacer"></div>
        <button class="quiet script-cancel" :disabled="saving" @click="mode = 'list'">取消</button>
        <button class="primary script-save" :disabled="saving" @click="save">
          <LoaderCircle v-if="saving" class="spin" /><Check v-else />{{
            draft.enabled ? '保存并启用' : '保存'
          }}
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.script-settings {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  width: 100%;
  container-type: inline-size;
  gap: 11px;
}
.script-top {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
.script-lead h3 {
  margin: 0 0 4px;
  font-size: 17px;
  font-weight: 650;
  color: var(--ink);
}
.script-lead p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--muted);
}
.script-add,
.script-import,
.script-save,
.script-cancel {
  flex: none;
  width: auto;
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}
.script-add,
.script-import {
  min-height: 34px;
  padding: 0 13px;
  font-size: 13px;
}
.script-import {
  border-radius: 9px;
}
.script-top-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.script-add svg.lucide,
.script-import svg.lucide,
.script-save svg.lucide {
  width: 15px;
  height: 15px;
}
.script-settings.dragging {
  outline: 2px dashed color-mix(in srgb, var(--brand) 55%, transparent);
  outline-offset: 8px;
  border-radius: 10px;
}
.script-drop {
  position: absolute;
  inset: 0;
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  backdrop-filter: blur(2px);
  color: var(--accent);
  font-size: 13px;
  font-weight: 600;
  pointer-events: none;
}
.script-drop svg.lucide {
  width: 22px;
  height: 22px;
}
.script-warn {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 9px 12px;
  border-radius: 10px;
  background: var(--tint);
  border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--rule));
  color: var(--body);
  font-size: 12px;
  line-height: 1.55;
}
.script-warn svg.lucide {
  flex: none;
  width: 15px;
  height: 15px;
  margin-top: 1px;
  color: var(--accent);
}
.script-error {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--accent);
  font-size: 12.5px;
}
.script-error svg.lucide {
  width: 14px;
  height: 14px;
}
.script-loading {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 26px 0;
  color: var(--muted);
  font-size: 13px;
}
.script-loading svg.lucide {
  width: 16px;
  height: 16px;
}
.script-empty-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 28px 22px;
  border: 1px dashed var(--rule);
  border-radius: 14px;
  background: color-mix(in srgb, var(--soft) 60%, transparent);
  text-align: center;
}
.script-empty-icon {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin-bottom: 2px;
  border-radius: 13px;
  background: var(--tint);
  color: var(--accent);
}
.script-empty-icon svg.lucide {
  width: 21px;
  height: 21px;
}
.script-empty-card strong {
  font-size: 14px;
  color: var(--ink);
}
.script-empty-card > span {
  max-width: 360px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--muted);
}
.script-empty-card .script-add {
  margin-top: 6px;
}
.script-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.script-card {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--rule);
  border-radius: 12px;
  background: var(--surface);
  transition:
    border-color 0.18s ease,
    box-shadow 0.18s ease;
}
.script-card:hover,
.script-card.open {
  border-color: color-mix(in srgb, var(--brand) 32%, var(--rule));
  box-shadow: 0 3px 14px #101a2a0d;
}
.script-row {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 11px 13px 8px;
}
.script-dot {
  flex: none;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--dim);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dim) 16%, transparent);
}
.script-dot.running {
  background: var(--green);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--green) 18%, transparent);
}
.script-dot.pending {
  background: var(--number);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--number) 18%, transparent);
  animation: script-pulse 1.4s ease-in-out infinite;
}
.script-dot.error {
  background: var(--rose);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--rose) 18%, transparent);
}
@keyframes script-pulse {
  50% {
    opacity: 0.45;
  }
}
.script-info {
  flex: 1;
  min-width: 0;
}
.script-title {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.script-title strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13.5px;
  font-weight: 620;
  color: var(--ink);
}
.script-kind.userscript {
  color: var(--accent);
  background: var(--tint);
  border-color: color-mix(in srgb, var(--accent) 24%, var(--rule));
}
.script-userscript-tip {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 0 !important;
  padding: 8px 11px;
  border-radius: 9px;
  background: var(--soft);
  color: var(--muted) !important;
  font-size: 12px !important;
  line-height: 1.55 !important;
}
.script-userscript-tip svg.lucide {
  flex: none;
  width: 14px;
  height: 14px;
  margin-top: 2px;
  color: var(--accent);
}
.script-kind {
  flex: none;
  padding: 1px 7px;
  border-radius: 6px;
  background: var(--soft);
  border: 1px solid var(--rule);
  color: var(--muted);
  font-size: 11px;
  font-weight: 550;
}
.script-info small {
  display: block;
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--muted);
}
.script-info small.script-err-text {
  color: var(--rose);
}
.script-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 0 8px 8px 30px;
}
.script-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border-radius: 7px;
  color: var(--muted);
  font-size: 12px;
  font-weight: 520;
  background: transparent;
  white-space: nowrap;
}
.script-action svg.lucide {
  width: 13px;
  height: 13px;
}
.script-action:hover,
.script-action.active {
  color: var(--body);
  background: var(--hover);
}
.script-action.danger:hover,
.script-action.danger.confirming {
  color: var(--rose);
  background: color-mix(in srgb, var(--rose) 10%, transparent);
}
.script-chevron {
  transition: transform 0.2s ease;
}
.script-action.active .script-chevron {
  transform: rotate(180deg);
}
.script-log {
  margin: 0 10px 10px;
  max-height: 168px;
  overflow: auto;
  padding: 10px 12px;
  border-radius: 9px;
  background: #161b26;
  color: #dbe4f3;
  font:
    12px/1.55 'JetBrains Mono',
    Consolas,
    monospace;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.script-edit-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.script-back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 9px;
  padding-left: 0;
  border-radius: 8px;
  color: var(--muted);
  font-size: 12.5px;
  background: transparent;
}
.script-back:hover {
  color: var(--body);
  background: var(--hover);
}
.script-back svg.lucide {
  width: 14px;
  height: 14px;
}
.script-kind-badge {
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--tint);
  color: var(--accent);
  font-size: 11.5px;
  font-weight: 600;
}
.script-edit-lead {
  margin: -4px 0 0 !important;
  font-size: 12.5px !important;
  color: var(--muted) !important;
}
.script-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 190px;
  gap: 12px;
}
.script-fields label {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
}
.script-fields input,
.script-fields select {
  width: 100%;
  border: 1px solid var(--rule);
  border-radius: 9px;
  padding: 8px 10px;
  background: var(--soft);
  color: var(--body);
  font: inherit;
  font-size: 13px;
}
.script-fields input:focus,
.script-fields select:focus,
.script-editor:focus {
  outline: 2px solid color-mix(in srgb, var(--brand) 42%, transparent);
  outline-offset: -1px;
}
.script-editor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 2px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
}
.script-editor-head .script-action {
  padding-right: 0;
}
.script-editor {
  width: 100%;
  height: clamp(150px, 24dvh, 184px);
  min-width: 0;
  max-height: 44dvh;
  min-height: 150px;
  resize: vertical;
  border: 1px solid var(--rule);
  border-radius: 10px;
  padding: 11px 12px;
  background: var(--soft);
  color: var(--body);
  font:
    12.5px/1.6 'JetBrains Mono',
    Consolas,
    monospace;
  tab-size: 2;
  white-space: pre;
  overflow: auto;
}
.script-help summary {
  cursor: pointer;
  user-select: none;
  font-size: 12px;
  color: var(--muted);
  padding: 2px 0;
}
.script-help p {
  margin: 6px 0 0 !important;
  padding: 9px 11px;
  border-radius: 9px;
  background: var(--soft);
  font-size: 12px !important;
  line-height: 1.6 !important;
  color: var(--muted) !important;
}
.script-save-row {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--surface);
  position: sticky;
  bottom: -2px;
  padding: 10px 0 4px;
  border-top: 1px solid var(--rule);
  flex-wrap: wrap;
}
.script-enable {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  color: var(--body);
  cursor: pointer;
}
.script-enable input {
  width: 15px;
  height: 15px;
  accent-color: var(--brand);
}
.script-save-row .script-save {
  min-height: 34px;
  padding: 0 16px;
  font-size: 13px;
}
.script-save-row .script-cancel {
  min-height: 34px;
  padding: 0 12px;
  font-size: 12.5px;
}
.script-error {
  color: var(--rose);
  overflow-wrap: anywhere;
}
.script-actions {
  flex-wrap: wrap;
}
.script-fields label,
.script-fields input,
.script-fields select {
  min-width: 0;
}
.script-settings > * {
  max-width: 100%;
}
@container (max-width:420px) {
  .script-top {
    gap: 10px;
  }
  .script-fields {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
  .script-fields select {
    padding-inline: 4px;
  }
  .script-save-row {
    gap: 4px;
  }
  .script-save-row .script-save,
  .script-save-row .script-cancel {
    padding: 0 8px;
  }
}
@container (max-width:315px) {
  .script-fields {
    grid-template-columns: 1fr;
  }
  .script-enable {
    width: 100%;
  }
  .script-top-actions {
    flex-wrap: wrap;
    gap: 4px;
  }
  .script-top-actions button {
    padding: 0 8px;
  }
}
</style>
