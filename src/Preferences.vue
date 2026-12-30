<script setup>
import PortraitPicker from './PortraitPicker.vue'
import ScriptSettings from './ScriptSettings.vue'
import { ref, computed } from 'vue'
import {
  Palette,
  CodeXml,
  Monitor,
  Keyboard,
  Sun,
  Moon,
  Check,
  FolderOpen,
  Upload,
  Download,
  RefreshCw,
  ArchiveRestore,
  Minus,
  Plus,
  SquareTerminal,
} from 'lucide-vue-next'
const props = defineProps([
  'settings',
  'desktop',
  'browserMode',
  'autoUpdate',
  'autoLogin',
  'updateState',
  'busy',
  'home',
  'notice',
  'start',
])
const emit = defineEmits(['browser', 'auto', 'auto-login', 'check', 'install', 'import', 'export'])
const line = ref(props.updateState?.mode || 'auto')
const base = ref(props.updateState?.customUrl || '')
const hint = ref('')
const checking = computed(() => ['checking', 'downloading'].includes(props.updateState.phase))
const ready = computed(() => props.updateState.phase === 'downloaded')
const dirty = computed(
  () => line.value !== props.updateState.mode || base.value !== props.updateState.customUrl
)
const status = computed(() => {
  const u = props.updateState
  if (u.phase === 'checking') return '正在获取并验证更新清单…'
  if (u.phase === 'downloading') return '正在下载 v' + u.version + ' · ' + u.source + ' · ' + u.percent + '%'
  if (u.phase === 'error') return u.message
  const time = u.checked
    ? new Date(u.checked).toLocaleString('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ''
  return [u.message || (time ? '上次检查' : 'Windows 桌面版 · x64'), u.source, time]
    .filter(Boolean)
    .join(' · ')
})
function selectLine() {
  base.value = props.updateState.customUrl || ''
  return changeLine()
}
async function changeLine() {
  hint.value = ''
  if (line.value === 'custom' && !base.value.trim()) return
  const result = await props.desktop.setUpdateSource(line.value, base.value.trim())
  if (!result.ok) hint.value = result.error || '无法保存线路'
  else base.value = result.customUrl || ''
}
async function importUpdate() {
  hint.value = ''
  const result = await props.desktop.importUpdate()
  if (result?.error) hint.value = result.error
}
const groups = [
  ['外观', Palette],
  ['编辑器', CodeXml],
  ...(props.desktop
    ? [
        ['桌面与更新', Monitor],
        ['全局脚本', SquareTerminal],
      ]
    : []),
  ['快捷键', Keyboard],
]
const initial = groups.some(([name]) => name === props.start) ? props.start : props.home ? '外观' : '编辑器'
const page = ref(initial)
const shortcuts = computed(() => [
  ['打开设置', 'Ctrl ,'],
  ['搜索作业、题库或收藏', 'Ctrl K'],
  ['运行代码', 'Ctrl Enter'],
  ['查找代码', 'Ctrl F'],
  ['排版代码', 'Alt Shift F'],
  ['保存草稿', 'Ctrl S'],
  ...(props.settings.complete
    ? [
        ['触发补全', 'Ctrl Space'],
        ['接受补全', 'Tab'],
      ]
    : []),
  ['关闭弹窗或退出专注', 'Esc'],
])
const choices = [
  { key: 'complete', label: '智能补全', detail: '根据当前代码和上下文推荐候选项' },
  { key: 'wrap', label: '自动换行', detail: '长行在编辑器边缘折行显示' },
]
</script>
<template>
  <div class="preferences">
    <div class="pref-nav">
      <button v-for="[name, icon] of groups" :key="name" :aria-pressed="page === name" @click="page = name">
        <component :is="icon" />{{ name }}
      </button>
      <div class="spacer"></div>
      <small>更改自动保存</small>
    </div>
    <section class="pref-body" :key="page">
      <h3 v-if="page !== '全局脚本'">{{ page }}</h3>
      <template v-if="page === '外观'">
        <div class="schemes">
          <button
            v-for="d in [false, true]"
            :key="String(d)"
            :aria-pressed="settings.dark === d"
            @click="settings.dark = d"
          >
            <span class="mini-app" :class="{ ink: d }"><i></i><i></i><i></i></span>
            <span
              ><Moon v-if="d" /><Sun v-else />{{ d ? '深色' : '浅色' }}<Check v-if="settings.dark === d"
            /></span>
          </button>
        </div>
        <PortraitPicker v-model="settings.avatar" />
        <div
          class="pref-line"
          v-for="row in [
            ['compact', '紧凑列表', '减小作业和题目的行距'],
            ['motion', '界面动效', '头图视差、飞行动画与页面过渡'],
          ]"
          :key="row[0]"
        >
          <div>
            {{ row[1] }}<small>{{ row[2] }}</small>
          </div>
          <button
            class="switcher"
            role="switch"
            :aria-label="row[1]"
            :aria-checked="settings[row[0]]"
            @click="settings[row[0]] = !settings[row[0]]"
          ></button>
        </div>
      </template>
      <template v-else-if="page === '编辑器'">
        <div
          class="code-preview"
          :style="{ fontFamily: settings.font + ', monospace', fontSize: settings.size + 'px' }"
        >
          <span>int</span> <b>main</b>() {<br /><i :style="{ paddingLeft: settings.tab + 'ch' }"></i
          ><span>return</span> <em>0</em>;<br />}
        </div>
        <div class="pref-line">
          代码字体<select v-model="settings.font" aria-label="代码字体">
            <option v-for="font in ['JetBrains Mono', 'Fira Code', 'Consolas', 'monospace']" :key="font">
              {{ font }}
            </option>
          </select>
        </div>
        <div class="pref-line">
          字号
          <div class="sizing">
            <button class="icon" title="减小字号" :disabled="settings.size <= 12" @click="settings.size--">
              <Minus /></button
            >{{ settings.size }} px<button
              class="icon"
              title="增大字号"
              :disabled="settings.size >= 26"
              @click="settings.size++"
            >
              <Plus />
            </button>
          </div>
        </div>
        <div class="pref-line">
          缩进空格
          <div class="options">
            <button
              v-for="n in [2, 4, 8]"
              :key="n"
              :aria-pressed="settings.tab === n"
              @click="settings.tab = n"
            >
              {{ n }}
            </button>
          </div>
        </div>
        <div v-for="c of choices" :key="c.key" class="pref-line">
          <div>
            {{ c.label }}<small>{{ c.detail }}</small>
          </div>
          <button
            class="switcher"
            role="switch"
            :aria-label="c.label"
            :aria-checked="settings[c.key]"
            @click="settings[c.key] = !settings[c.key]"
          ></button>
        </div>
      </template>
      <template v-else-if="page === '桌面与更新'">
        <div class="pref-section">
          <h4 class="pref-group">版本与更新</h4>
          <div class="pref-card">
            <div class="pref-line release-line">
              <div role="status">
                NewOJ {{ desktop.version }} <span v-if="ready"> → {{ updateState.version }}</span>
                <small :class="{ 'release-error': updateState.phase === 'error' }">{{ status }}</small>
              </div>
              <button v-if="ready" class="primary" :disabled="busy" @click="emit('install')">重启安装</button>
              <button v-else class="quiet" @click="emit('check')" :disabled="checking || dirty">
                <RefreshCw :class="{ spin: checking }" />{{
                  checking ? (updateState.phase === 'checking' ? '检查中' : '下载中') : '检查更新'
                }}
              </button>
              <i
                v-if="updateState.phase === 'downloading'"
                :style="{ transform: 'scaleX(' + updateState.percent / 100 + ')' }"
              ></i>
            </div>
            <div class="pref-line">
              <div>
                更新线路<small>{{
                  {
                    auto: '并行检查，选择最新签名版本',
                    relay: '仅使用两条加速线路',
                    direct: 'GitHub 原站和 API',
                    custom: '仅从指定目录获取更新',
                  }[line]
                }}</small>
              </div>
              <select v-model="line" :disabled="checking || ready" aria-label="更新线路" @change="selectLine">
                <option value="auto">自动择优</option>
                <option value="relay">仅加速</option>
                <option value="direct">GitHub 直连</option>
                <option value="custom">自建源</option>
              </select>
            </div>
            <div class="release-dir" v-if="line === 'custom' || (line === 'auto' && updateState.customUrl)">
              <input
                aria-label="更新目录"
                @keydown.enter.prevent="changeLine"
                v-model="base"
                :disabled="checking || ready"
                maxlength="500"
                placeholder="https://example.cn/newoj/"
                type="url"
              />
              <button
                class="quiet"
                :disabled="!dirty || checking || ready || (line === 'custom' && !base.trim())"
                @click="changeLine"
              >
                保存
              </button>
            </div>
            <div class="pref-line">
              <div>自动更新<small>启动、网络恢复和定时检查，退出时安装。</small></div>
              <button
                class="switcher"
                role="switch"
                aria-label="自动检查更新"
                :aria-checked="autoUpdate"
                @click="emit('auto', !autoUpdate)"
              ></button>
            </div>
            <div class="pref-line">
              <div>离线更新<small>将安装包和 newoj.json 放在同一目录。</small></div>
              <button class="quiet" :disabled="checking || ready" @click="importUpdate">
                <ArchiveRestore />选择清单
              </button>
            </div>
          </div>
          <small class="release-error hint" v-if="hint" role="alert">{{ hint }}</small>
        </div>
        <div class="pref-section">
          <h4 class="pref-group">登录与启动</h4>
          <div class="pref-card">
            <div class="pref-line">
              <div>
                自动登录<small>登录成功后加密保存账号和密码，下次启动自动登录；退出登录会清除。</small>
              </div>
              <button
                class="switcher"
                role="switch"
                aria-label="自动登录"
                :aria-checked="autoLogin"
                @click="emit('auto-login', !autoLogin)"
              ></button>
            </div>
            <div class="pref-line">
              <div>浏览器模式<small>开启后在托盘运行并开机自启，可从托盘切回桌面版。</small></div>
              <button
                class="switcher"
                role="switch"
                aria-label="浏览器模式"
                :disabled="busy"
                :aria-checked="browserMode"
                @click="emit('browser', !browserMode)"
              ></button>
            </div>
          </div>
        </div>
        <div class="pref-section">
          <h4 class="pref-group">文件与数据</h4>
          <div class="pref-card">
            <div class="pref-line">
              <div>代码文件<small v-if="home">从首页导入会打开本地调试</small></div>
              <div class="actions">
                <button class="quiet" :disabled="busy" @click="emit('import')"><Upload />导入</button
                ><button class="quiet" :disabled="home" @click="emit('export')"><Download />导出</button>
              </div>
            </div>
            <div class="pref-line">
              本机数据<button class="quiet" @click="desktop.openDataDir()"><FolderOpen />打开目录</button>
            </div>
          </div>
        </div>
        <p role="status" v-if="notice">{{ notice }}</p>
      </template>
      <template v-else-if="page === '全局脚本'">
        <ScriptSettings :desktop="desktop" />
      </template>
      <template v-else
        ><div class="pref-line" v-for="[title, keys] in shortcuts" :key="title">
          {{ title }}
          <div>
            <kbd v-for="key in keys.split(' ')" :key="key">{{ key }}</kbd>
          </div>
        </div></template
      >
    </section>
  </div>
</template>
<style scoped>
.release-line {
  position: relative;
}
.release-line > div {
  min-width: 0;
  overflow-wrap: anywhere;
}
.release-line > i {
  position: absolute;
  bottom: -1px;
  left: 0;
  width: 100%;
  height: 2px;
  background: var(--brand);
  transform-origin: left;
  transition: transform 0.18s ease;
}
.release-line > button,
.pref-line .quiet {
  flex: none;
  white-space: nowrap;
}
.pref-body .release-dir {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 0 0 12px;
}
.pref-section + .pref-section {
  margin-top: 16px;
}
.pref-group {
  margin: 0 0 8px 2px;
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.02em;
  color: var(--muted);
}
.pref-card {
  padding: 0 16px;
  border: 1px solid var(--rule);
  border-radius: 12px;
  background: var(--surface);
}
.pref-card .pref-line {
  min-height: 52px;
  padding: 10px 0;
}
.pref-card .pref-line:last-child {
  border-bottom: none;
}
.pref-body .release-error.hint {
  display: block;
  margin: 6px 2px 0;
}
.pref-body .release-dir > button {
  width: auto;
  margin: 0;
}
.pref-body .release-dir input {
  width: 100%;
  min-width: 0;
  flex: 1;
  border-radius: 8px;
  padding: 7px 10px;
  background: var(--soft);
  border: 1px solid var(--rule);
  color: var(--body);
  font: inherit;
  font-size: 13px;
}
.pref-body .release-error {
  color: var(--accent);
  font-size: 12px;
}
</style>
