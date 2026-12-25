<script setup>
import {
  ref,
  reactive,
  computed,
  watch,
  onMounted,
  onBeforeUnmount,
  nextTick,
  defineAsyncComponent,
} from 'vue'
import {
  BookOpen,
  Undo2,
  Redo2,
  WandSparkles,
  Check,
  Crosshair,
  House,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  Settings,
  FileText,
  History,
  List,
  Clock3,
  Cpu,
  Copy,
  ClipboardCopy,
  CloudCheck,
  CloudOff,
  CodeXml,
  RotateCcw,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  SquareTerminal,
  Play,
  Send,
  Plus,
  Minus,
  X,
  ArrowLeft,
  RefreshCw,
  CheckCircle2,
  CircleAlert,
  LoaderCircle,
  LogOut,
  Square,
  ChevronUp,
  Trash2,
} from 'lucide-vue-next'
import Home from './Home.vue'
import './polish.css'
const Editor = defineAsyncComponent(() => import('./Editor.vue'))
import { demo, starter, code } from './examples'
import { statementMarkdown } from './statement'
import { statusNames, summarize } from './progress'
import { useSchool, letter, read, write, bridge, needsBridge } from './session'
const render = ref(null)
const showingStars = ref(false)
const message = ref('')
let timer
function notify(text) {
  message.value = text
  clearTimeout(timer)
  timer = setTimeout(() => (message.value = ''), 3200)
}
const {
  home,
  goHome,
  resume,
  route,
  recent,
  favorites,
  favorite,
  practice,
  progress,
  mark,
  days,
  list,
  user,
  identity,
  modal,
  error,
  loading,
  authBusy,
  selected,
  questions,
  idx,
  stats,
  assignment,
  problem,
  problems,
  page,
  pages,
  search,
  syncing,
  syncError,
  visible,
  target,
  api,
  logout,
  sync,
  open,
  login,
  choose,
  change,
  restore,
} = useSchool(notify)
const settings = reactive({
  ...{ font: 'JetBrains Mono', size: 15, tab: 4, wrap: false, dark: false },
  ...read('settings', {}),
})
watch(settings, (x) => write('settings', x))
const workspace = ref(),
  article = ref(),
  dialog = ref(),
  panel = ref(),
  mobile = ref('read'),
  focus = ref(''),
  ratio = ref(read('ratio', 46)),
  rowHeight = ref(0)
const lang = ref('cpp'),
  source = ref(''),
  pos = ref([1, 1]),
  saved = ref(true),
  left = ref('text'),
  bottom = ref('cases'),
  collapsed = ref(false)
const cases = ref([]),
  current = ref(0),
  test = computed(() => cases.value[current.value]),
  running = ref(false),
  sending = ref(false),
  result = ref(null),
  history = ref([]),
  historyMsg = ref('')
const isDemo = computed(() => problem.value.cid === 'demo')
const slug = computed(() =>
  [isDemo.value ? 'demo' : user.value, problem.value.cid, problem.value.pid, lang.value].join(':')
)
const template = computed(() =>
  isDemo.value && idx.value === 0 && lang.value === 'cpp' ? code : starter[lang.value]
)
const sections = computed(() =>
  problem.value.sections.map((s) =>
    s.md ? { name: s.name, html: render.value?.(s.md, problem.value.images) } : s
  )
)
const started = ref(false)
const editor = ref()
const formatting = ref(false)
const formatted = ref(false)
let formatter, formatTimer, flashTimer
function formatCode() {
  if (formatting.value || !source.value.trim() || !editor.value) return
  const original = source.value,
    key = slug.value
  formatting.value = true
  const fail = () => {
    formatting.value = false
    clearTimeout(formatTimer)
    formatter?.terminate()
    formatter = null
    notify('未能完成格式化，已保留原代码')
  }
  formatter ??= new Worker(new URL('./format.js', import.meta.url), { type: 'module' })
  formatter.onerror = fail
  formatter.onmessage = ({ data }) => {
    clearTimeout(formatTimer)
    formatting.value = false
    if (key !== slug.value || source.value !== original) return
    if (data.error || !data.text) return fail()
    if (original !== data.text) editor.value.replace(data.text)
    formatted.value = true
    clearTimeout(flashTimer)
    flashTimer = setTimeout(() => (formatted.value = false), 1500)
    notify(original === data.text ? '代码格式已规范' : '已格式化，可按 Ctrl + Z 撤销')
  }
  formatTimer = setTimeout(fail, 90000)
  formatter.postMessage({ source: original, lang: lang.value, tab: settings.tab })
}
function toggleFocus() {
  const flip = () => {
    focus.value = focused.value ? '' : 'code'
  }
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return flip()
  document.startViewTransition(async () => {
    flip()
    await nextTick()
  })
}
const starred = computed(() =>
  favorites.value.some((x) => x.cid === problem.value.cid && x.pid === problem.value.pid)
)
function showHome(stars = false) {
  showingStars.value = stars
  goHome()
}
watch(home, async (value) => {
  if (value) return
  started.value = true
  document.title = problem.value.title + ' · NewOJ'
  if (!render.value) render.value = (await import('./markdown')).render
})
watch(user, () => (showingStars.value = false))
const locked = computed(() => loading.value || sending.value)
const focused = computed(() => focus.value === 'code')
const labels = {
  settings: '编辑器设置',
  login: '登录 LBOJ',
  assignments: '比赛作业',
  profile: '个人数据',
  reset: '重置代码',
  submit: '确认提交',
  questions: '题目列表',
  statement: '复制题面（Markdown）',
}
let worker,
  timeout,
  counter = 0
const copied = ref(false)
const manualCopy = ref('')
let copyTimer
async function copy(value, statement = false) {
  const original = problem.value
  try {
    await navigator.clipboard.writeText(value)
    if (statement && original === problem.value) {
      copied.value = true
      clearTimeout(copyTimer)
      copyTimer = setTimeout(() => (copied.value = false), 1800)
    }
    notify(statement ? '题面已复制为 Markdown' : '已复制到剪贴板')
  } catch {
    if (statement && original === problem.value && !modal.value) {
      manualCopy.value = value
      open('statement')
    } else notify('复制失败，请手动选择文本复制')
  }
}
function copyStatement() {
  return copy(statementMarkdown(problem.value, letter(idx.value)), true)
}
function edit(value) {
  practice()
  source.value = value
  saved.value = write('draft:' + slug.value, value)
}
function discard() {
  edit(template.value)
  result.value = null
  tab('cases')
  open('')
  notify('已重置，可在编辑器中撤销')
}
function addCase() {
  cases.value.push({ input: '', output: '', custom: true })
  current.value = cases.value.length - 1
}
function deleteCase() {
  cases.value.splice(current.value, 1)
  current.value = Math.max(0, current.value - 1)
}
function tab(name) {
  bottom.value = name
  collapsed.value = false
}
function stop() {
  clearTimeout(timeout)
  worker?.terminate()
  worker = null
  if (running.value) result.value = { label: '已停止运行' }
  running.value = false
}
function run() {
  if (running.value) return stop()
  if (sending.value || !test.value) return
  practice()
  const { input, output, custom } = test.value
  if (
    !input.trim() &&
    /\b(?:cin\s*>>|scanf\s*\(|getchar\s*\(|getline\s*\(\s*(?:std::)?cin)/.test(source.value)
  ) {
    notify('当前输入为空，程序可能读不到数据。可在测试用例中填写输入。')
  }
  const index = current.value
  const runningSource = source.value
  tab('result')
  running.value = true
  result.value = { label: '正在加载本地编译器', progress: 0 }
  if (!worker) worker = new Worker(new URL('./compile.js', import.meta.url), { type: 'module' })
  const fail = (error) => {
    stop()
    result.value = { label: '运行失败', error }
  }
  worker.onerror = (e) => fail(e.message || '编译器启动失败，请检查本地资源。')
  function watchDownload() {
    clearTimeout(timeout)
    timeout = setTimeout(() => fail('加载长时间没有进展，请检查网络后重试。'), 180000)
  }
  worker.onmessage = ({ data }) => {
    if (data.progress !== undefined) {
      watchDownload()
      result.value.progress = data.progress
      if (data.progress === 100) result.value.label = '正在初始化编译器'
      return
    }
    if (data.phase === 'compile') {
      result.value = { label: '正在编译，首次编译可能需要一些时间…' }
      clearTimeout(timeout)
      timeout = setTimeout(() => fail('编译超时，请检查代码或重试。'), 120000)
      return
    }
    if (data.phase === 'run') {
      result.value = { label: '正在运行…' }
      clearTimeout(timeout)
      timeout = setTimeout(() => fail('运行超时，检查循环和输入。'), 15000)
      return
    }
    clearTimeout(timeout)
    running.value = false
    if (data.error?.includes('memory access out of bounds')) {
      data.error = !input.trim()
        ? '当前测试输入为空。请检查输入是否完整，再检查数组下标。\n' + data.error
        : '程序访问了无效内存，请检查输入格式、数组下标和递归深度。\n' + data.error
    }
    const cmp = (x) =>
      x
        .replaceAll('\r', '')
        .trim()
        .replace(/[ \t]+$/gm, '')
    const compare = !custom || !!output
    const ok = !data.error && (!compare || cmp(data.out) === cmp(output))
    const mark = data.error?.match(/main\.(?:cpp|c):(\d+):(\d+):\s*(?:fatal )?error:/)
    result.value = {
      location: mark && { line: Number(mark[1]), column: Number(mark[2]) },
      runningSource,
      runMs: data.runMs,
      cached: data.cached,
      label: data.error
        ? '编译或运行出错'
        : !compare
          ? '运行完成'
          : (custom ? '自定义用例' : '样例 ' + (index + 1)) + (ok ? ' 通过' : ' 输出不符'),
      ok,
      error: data.error,
      out: data.out,
      expected: compare && !ok && !data.error ? output : undefined,
    }
  }
  watchDownload()
  worker.postMessage({
    source: source.value,
    input,
    lang: lang.value,
    baseUrl: new URL('./clang/', location.href).href,
  })
}
async function records() {
  const id = slug.value
  left.value = 'history'
  history.value = []
  historyMsg.value = '正在加载…'
  if (isDemo.value) {
    historyMsg.value = '示例题没有学校提交记录'
    return
  }
  try {
    const rows = await api('history', target.value)
    if (id === slug.value) mark(target.value, summarize(rows))
    if (id !== slug.value) return
    history.value = rows
    historyMsg.value = rows.length ? '' : '本题还没有提交记录'
  } catch (e) {
    historyMsg.value = e.message
  }
}
const compiler = ref('')
async function confirm() {
  if (!user.value) return open('login')
  if (isDemo.value) {
    notify('请选择学校作业，示例题只支持本地运行。')
    return open('assignments')
  }
  compiler.value = ''
  open('submit')
  try {
    const data = await api('prepare', { ...target.value, language: lang.value })
    if (modal.value === 'submit') compiler.value = data.compiler
  } catch (e) {
    if (modal.value === 'submit') error.value = e.message
  }
}
async function judge(sid) {
  if (sending.value || running.value) return
  const id = ++counter
  mobile.value = 'code'
  focus.value = ''
  sending.value = true
  tab('result')
  result.value = { label: sid ? '正在查询评测…' : '正在提交代码…' }
  if (!sid) open('')
  try {
    if (!sid) ({ sid } = await api('submit', { ...target.value, language: lang.value, source: source.value }))
    for (let i = 0; i < 35; i++) {
      if (counter !== id) return
      const info = await api('result', { sid })
      if (counter !== id) return
      result.value = { ...info, sid, ok: info.done ? info.code === 4 : undefined }
      mark(target.value, !info.done ? 'pending' : info.code === 4 ? 'ac' : 'failed')
      if (info.done) {
        if (left.value === 'history') records()
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 1800))
    }
    result.value = { label: '仍在评测，稍后可在提交记录查看。', sid }
  } catch (e) {
    if (counter === id) result.value = { label: '未能确认评测结果', sid, error: e.message }
  } finally {
    if (counter === id) sending.value = false
  }
}
function close() {
  if (!authBusy.value) {
    identity.password = ''
    open('')
  }
}
function resetSplit() {
  ratio.value = 46
  write('ratio', 46)
}
function resize(e, vertical) {
  e.preventDefault()
  const node = e.currentTarget
  node.setPointerCapture(e.pointerId)
  const { left, width } = workspace.value.getBoundingClientRect()
  const { height, bottom } = panel.value.getBoundingClientRect()
  node.onpointermove = (ev) => {
    if (vertical) {
      collapsed.value = false
      rowHeight.value = Math.max(110, Math.min(height * 0.6, bottom - ev.clientY - 64))
    } else ratio.value = Math.max(32, Math.min(68, (100 * (ev.clientX - left)) / width))
  }
  node.onlostpointercapture = () => {
    node.onpointermove = null
    write('ratio', ratio.value)
  }
}
watch(modal, async (name) => {
  await nextTick()
  if (name && !dialog.value.open) dialog.value.showModal()
  if (!name) dialog.value.close()
  if (name === 'login') dialog.value.querySelector('input')?.focus()
  if (name === 'statement') dialog.value.querySelector('textarea')?.select()
  else manualCopy.value = ''
})
watch(
  slug,
  () => {
    stop()
    source.value = read('draft:' + slug.value, template.value)
    pos.value = [1, 1]
    saved.value = true
    result.value = null
  },
  { immediate: true }
)
watch(
  problem,
  (p) => {
    copied.value = false
    counter++
    sending.value = false
    result.value = null
    current.value = 0
    left.value = 'text'
    bottom.value = 'cases'
    cases.value = (p.examples || p.sections.flatMap((s) => s.examples || [])).map((x) => ({ ...x }))
    if (!cases.value.length) addCase()
    mobile.value = 'read'
    focus.value = ''
    if (article.value) article.value.scrollTop = 0
    document.title = home.value ? '首页 · NewOJ' : p.title + ' · NewOJ'
  },
  { immediate: true }
)
function escape(e) {
  if (e.key === 'Escape' && !modal.value) focus.value = ''
}
onMounted(() => {
  restore()
  window.addEventListener('hashchange', route)
  window.addEventListener('keydown', escape)
})
onBeforeUnmount(() => {
  clearTimeout(copyTimer)
  clearTimeout(timer)
  formatter?.terminate()
  clearTimeout(formatTimer)
  clearTimeout(flashTimer)
  stop()
  window.removeEventListener('hashchange', route)
  window.removeEventListener('keydown', escape)
})
</script>

<template>
  <div class="app" :class="{ dark: settings.dark, 'at-home': home }">
    <header>
      <button class="brand" title="返回首页" @click="showHome()" :disabled="sending">
        <img src="/logo.svg" alt="" />NewOJ
      </button>
      <nav v-if="home" class="home-nav">
        <button :class="{ here: !showingStars }" @click="showHome()"><House />首页</button>
        <button @click="open('assignments')"><BookOpen />比赛作业</button>
        <button :class="{ here: showingStars }" @click="showingStars = !showingStars">
          <Bookmark />收藏
        </button>
      </nav>
      <template v-else>
        <i class="bar"></i>
        <button class="icon return-home" @click="showHome()" :disabled="sending" title="返回首页">
          <ArrowLeft />
        </button>
        <button class="nav" @click="open('assignments')" :disabled="sending">
          <BookOpen />比赛作业<ChevronDown />
        </button>
        <ChevronRight class="crumb" />
        <button class="assignment" :disabled="sending" @click="open('questions')">
          <span>{{ assignment.title }}</span><small v-if="isDemo">示例</small>
        </button>
        <button
          class="icon mark-problem"
          :class="{ marked: starred }"
          :title="starred ? '取消收藏' : '收藏题目'"
          @click="favorite({ ...target, title: problem.title, task: assignment })"
        >
          <Bookmark />
        </button>
      </template>
      <div class="spacer"></div>
      <button
        class="icon"
        @click="settings.dark = !settings.dark"
        :title="settings.dark ? '浅色模式' : '深色模式'"
      >
        <Sun v-if="settings.dark" /><Moon v-else />
      </button>
      <button class="icon headSettings" title="设置" @click="open('settings')"><Settings /></button>
      <i class="bar last"></i>
      <button
        class="account"
        :aria-label="user ? '个人数据' : '登录 LBOJ'"
        :disabled="sending"
        @click="open(user ? 'profile' : 'login')"
      >
        <img src="/avatar.svg" alt="" /><span>{{ user || '登录 LBOJ' }}</span
        ><ChevronDown />
      </button>
    </header>
    <Home
      v-show="home"
      :active="home"
      :user="user"
      :items="list"
      :syncing="syncing"
      :sync-error="syncError"
      :recent="recent"
      :favorites="favorites"
      :days="days"
      :stars="showingStars"
      :loading="loading || sending"
      @select="choose"
      @resume="resume"
      @favorite="favorite"
      @open="open"
      @sync="sync()"
      @back="showHome()"
    />
    <nav v-if="!home" class="mobile">
      <button :class="{ active: mobile === 'read' }" @click="mobile = 'read'"><FileText />题目</button
      ><button :class="{ active: mobile === 'code' }" @click="mobile = 'code'"><CodeXml />写代码</button
      ><button @click="open('questions')" :disabled="sending"><List />题单</button>
    </nav>
    <main
      v-if="started"
      v-show="!home"
      ref="workspace"
      :class="[focus ? 'only-' + focus : '', 'mobile-' + mobile]"
      :style="{ '--split': ratio + '%' }"
    >
      <section class="paper panel">
        <nav class="toolbar">
          <button class="tab" :class="{ active: left === 'text' }" @click="left = 'text'">
            <FileText />题目描述
          </button>
          <button class="tab" :class="{ active: left === 'history' }" @click="records">
            <History />提交记录
          </button>
          <div class="spacer"></div>
          <button
            class="copy-statement"
            :class="{ copied }"
            title="复制题面（Markdown）"
            aria-label="复制题面（Markdown）"
            :disabled="loading"
            @click="copyStatement"
          >
            <Check v-if="copied" /><ClipboardCopy v-else />
            <span>{{ copied ? '已复制' : '复制题面' }}</span>
          </button>
          <div class="arrows">
            <button class="icon" title="上一题" @click="change(idx - 1)" :disabled="locked || !idx">
              <ChevronLeft />
            </button>
            <button class="count" title="题目列表" @click="open('questions')" :disabled="sending">
              {{ idx + 1 }} <span>/</span> {{ problems.length }}
            </button>
            <button
              class="icon"
              title="下一题"
              @click="change(idx + 1)"
              :disabled="locked || idx === problems.length - 1"
            >
              <ChevronRight />
            </button>
          </div>
          <button class="icon listing" title="题目列表" :disabled="sending" @click="open('questions')">
            <List />
          </button>
        </nav>
        <article ref="article">
          <div class="banner" :key="problem.pid + problem.cid">
            <h1 :class="{ 'long-title': problem.title.length >= 10 }">
              {{ letter(idx) }}. {{ problem.title }}
            </h1>
            <div class="info">
              <span v-if="problem.level" class="difficulty" :class="{ medium: problem.level === '中等' }">{{
                problem.level
              }}</span>
              <span v-if="problem.time"><Clock3 />{{ problem.time }}</span>
              <span v-if="problem.memory"><Cpu />{{ problem.memory }}</span>
            </div>
          </div>
          <div v-if="left === 'text'" class="body reveal" :key="slug.split(':').slice(0, -1).join(':')">
            <template v-for="(section, n) of sections" :key="n">
              <section v-if="!section.examples" class="block">
                <h2 v-if="section.name">{{ section.name }}</h2>
                <div class="markdown" v-html="section.html"></div>
              </section>
              <section v-else v-for="(s, i) in section.examples" :key="i" class="block">
                <h2>样例 {{ i + 1 }}</h2>
                <div class="pair">
                  <div class="sample" v-for="(text, key) in { 输入: s.input, 输出: s.output }" :key="key">
                    <div>
                      {{ key
                      }}<button class="icon" :title="'复制' + key" @click="copy(text)"><Copy /></button>
                    </div>
                    <pre>{{ text }}</pre>
                  </div>
                </div>
              </section>
            </template>
          </div>
          <div v-else class="body reveal">
            <h2>
              提交记录<button class="icon" title="刷新" @click="records"><RefreshCw /></button>
            </h2>
            <div class="empty" v-if="historyMsg">
              {{ historyMsg
              }}<button v-if="isDemo" class="primary" @click="open(user ? 'assignments' : 'login')">
                {{ user ? '选择作业' : '登录 LBOJ' }}
              </button>
            </div>
            <button
              v-for="row in history"
              :key="row.sid"
              class="row"
              :disabled="running || sending"
              @click="judge(row.sid)"
            >
              <span>#{{ row.sid }}</span
              ><span>{{ row.label }}</span
              ><small>{{ row.date }}</small
              ><ChevronRight />
            </button>
          </div>
        </article>
        <div v-if="loading && !modal" class="loading"><LoaderCircle class="spin" /></div>
      </section>
      <div
        class="resizer"
        role="separator"
        aria-label="调整分屏比例"
        aria-orientation="vertical"
        tabindex="0"
        @keydown.left.prevent="ratio = Math.max(32, ratio - 2)"
        @keydown.right.prevent="ratio = Math.min(68, ratio + 2)"
        @pointerdown="resize($event, false)"
        @dblclick="resetSplit"
      ></div>
      <section ref="panel" class="work panel" :class="{ working: running || sending }">
        <nav class="toolbar tools">
          <b class="file-tab" title="代码编辑器"><CodeXml />main.{{ lang }}</b>
          <div class="language">
            <select aria-label="编程语言" v-model="lang" :disabled="running || sending">
              <option value="cpp">C++ 17</option>
              <option value="c">C 17</option></select
            ><ChevronDown />
          </div>
          <div class="spacer"></div>
          <button class="icon undo" title="撤销  Ctrl + Z" @click="editor?.undo()"><Undo2 /></button>
          <button class="icon undo" title="重做  Ctrl + Y" @click="editor?.redo()"><Redo2 /></button>
          <i class="bar undo"></i>
          <button
            class="icon magic"
            title="格式化代码  Shift + Alt + F"
            @click="formatCode"
            :disabled="formatting"
          >
            <LoaderCircle class="spin" v-if="formatting" /><Check
              class="good"
              v-else-if="formatted"
            /><WandSparkles v-else />
          </button>
          <button class="icon" title="重置代码" :disabled="sending || running" @click="open('reset')">
            <RotateCcw />
          </button>
          <button class="icon" title="复制代码" @click="copy(source)"><Copy /></button>
          <button class="icon" title="编辑器设置" @click="open('settings')"><SlidersHorizontal /></button>
          <i class="bar"></i>
          <button class="icon zoom" :title="focused ? '恢复分屏' : '专注写代码'" @click="toggleFocus">
            <Minimize2 v-if="focused" /><Maximize2 v-else />
          </button>
        </nav>
        <Editor
          ref="editor"
          @format="formatCode"
          :key="slug"
          :modelValue="source"
          @update:modelValue="edit"
          :settings="settings"
          :language="lang"
          @position="pos = $event"
          @run="run"
          @save="notify(saved ? '草稿已保存在本机' : '本机存储空间不足')"
        />
        <div class="console" :class="{ collapsed }" :style="rowHeight ? { '--row': rowHeight + 'px' } : {}">
          <div class="horizontal" @pointerdown="resize($event, true)" @dblclick="rowHeight = 0"></div>
          <nav class="toolbar sub">
            <button class="tab" :class="{ active: bottom === 'cases' }" @click="tab('cases')">
              <SquareTerminal />测试用例
            </button>
            <button class="tab" :class="{ active: bottom === 'result' }" @click="tab('result')">
              <LoaderCircle v-if="sending || running" class="spin" /><Play v-else />运行结果
            </button>
            <div class="spacer"></div>
            <button class="icon" :title="collapsed ? '展开面板' : '收起面板'" @click="collapsed = !collapsed">
              <ChevronUp v-if="collapsed" /><ChevronDown v-else />
            </button>
          </nav>
          <div class="console-body" v-show="!collapsed">
            <template v-if="bottom === 'cases' && test">
              <div class="cases">
                <button
                  v-for="(item, i) in cases"
                  :key="i"
                  :class="{ selected: i === current }"
                  @click="current = i"
                >
                  {{ item.custom ? '自定义' : '样例' }} {{ i + 1 }}
                </button>
                <button class="icon" title="添加测试用例" @click="addCase"><Plus /></button>
                <button
                  v-if="test.custom && cases.length > 1"
                  class="icon"
                  title="删除测试用例"
                  @click="deleteCase"
                >
                  <Trash2 />
                </button>
              </div>
              <div class="pair fields" :key="current">
                <label
                  >输入<textarea
                    spellcheck="false"
                    v-model="test.input"
                    placeholder="输入测试数据"
                  ></textarea>
                </label>
                <label
                  >预期输出<textarea
                    spellcheck="false"
                    v-model="test.output"
                    :readonly="!test.custom"
                    placeholder="可选"
                  ></textarea>
                </label>
              </div>
            </template>
            <div v-else-if="result" class="result reveal" :key="result.label" aria-live="polite">
              <div class="burst" v-if="result.ok" aria-hidden="true">
                <i v-for="n in 12" :key="n" :style="{ '--n': n }"></i>
              </div>
              <b :class="result.ok ? 'good' : result.error || result.done ? 'bad' : ''"
                ><LoaderCircle v-if="running || sending" class="spin" /><CheckCircle2
                  v-else-if="result.ok"
                /><CircleAlert v-else />{{ result.label
                }}<span v-if="result.score != null">{{ result.score }} 分</span
                ><small v-if="result.sid">#{{ result.sid }}</small>
                <small v-if="result.runMs != null"
                  >{{ result.cached ? '已复用编译结果 · ' : '' }}{{ result.runMs || '< 1' }} ms</small
                ></b
              >
              <div class="download-progress" v-if="result.progress != null">
                <span><i :style="{ width: result.progress + '%' }"></i></span><b>{{ result.progress }}%</b>
                <small>首次运行需加载约 29 MB，已缓存的文件可重复使用。</small>
              </div>
              <small v-if="result.runningSource !== undefined && result.runningSource !== source"
                >代码已修改，结果对应运行时的版本。</small
              >
              <button
                class="jump-err"
                v-else-if="result.location"
                @click="editor?.goTo(result.location.line, result.location.column)"
              >
                <Crosshair />定位到第 {{ result.location.line }} 行，第 {{ result.location.column }} 列
              </button>
              <div v-if="result.out !== undefined && !result.error" class="pair">
                <label
                  >实际输出
                  <pre>{{ result.out || '（无输出）' }}</pre></label
                ><label v-if="result.expected !== undefined"
                  >预期输出
                  <pre>{{ result.expected }}</pre>
                </label>
              </div>
              <pre v-if="result.error || result.log">{{ result.error || result.log }}</pre>
              <div class="tests" v-if="result.tests?.length">
                <div
                  v-for="(t, i) in result.tests"
                  :key="i"
                  :class="/^(ac|accepted|正确)$/i.test(t.result) ? 'good' : 'bad'"
                >
                  {{ t.file }} · {{ t.result }}<small>{{ t.time }} · {{ t.memory }}</small>
                </div>
              </div>
              <p v-else-if="result.done && !result.log">学校未返回测试点明细。</p>
            </div>
            <div class="empty" v-else>运行当前用例后，可在这里查看输出。</div>
          </div>
        </div>
        <footer>
          <span class="saved"
            ><CloudCheck v-if="saved" /><CloudOff v-else />{{ saved ? '已自动保存' : '保存失败' }}</span
          >
          <span class="position">行 {{ pos[0] }}，列 {{ pos[1] }}</span>
          <div class="spacer"></div>
          <button class="run" title="Ctrl + Enter" :disabled="sending || loading" @click="run">
            <Square v-if="running" /><Play v-else />{{ running ? '停止' : '运行' }}
          </button>
          <button class="primary ts-button" @click="confirm" :disabled="running || locked">
            <Send />{{ sending ? '评测中' : '提交代码' }}
          </button>
        </footer>
      </section>
    </main>
    <dialog ref="dialog" @cancel.prevent="close" @click.self="close">
      <div class="dialog-inner" :key="modal">
        <div class="dialog-title">
          <button v-if="modal === 'questions'" class="icon" title="返回作业" @click="open('assignments')">
            <ArrowLeft />
          </button>
          {{ labels[modal] }}
          <div class="spacer"></div>
          <button class="icon" title="关闭" :disabled="authBusy" @click="close"><X /></button>
        </div>
        <div class="settings" v-if="modal === 'settings'">
          <label
            >代码字体<select v-model="settings.font">
              <option>JetBrains Mono</option>
              <option>Fira Code</option>
              <option>Consolas</option>
              <option>monospace</option>
            </select></label
          >
          <label
            >字号
            <div class="step">
              <button class="icon" :disabled="settings.size <= 12" @click="settings.size--"><Minus /></button
              >{{ settings.size }} px<button
                class="icon"
                :disabled="settings.size >= 26"
                @click="settings.size++"
              >
                <Plus />
              </button></div
          ></label>
          <label
            >缩进宽度<select v-model.number="settings.tab">
              <option v-for="n in [2, 4, 8]" :value="n">{{ n }} 个空格</option>
            </select></label
          >
          <label>自动换行<input type="checkbox" v-model="settings.wrap" /></label>
          <label>深色模式<input type="checkbox" v-model="settings.dark" /></label>
          <p>Ctrl + 空格 补全　·　Ctrl + Enter 运行　·　Ctrl + F 查找</p>
        </div>
        <template v-else-if="modal === 'statement'">
          <p>浏览器未允许自动复制。请按 Ctrl+C 或长按选中的题面复制。</p>
          <textarea class="manual-copy" aria-label="Markdown 题面" readonly :value="manualCopy"></textarea>
        </template>
        <form v-else-if="modal === 'login'" @submit.prevent="login">
          <p v-if="needsBridge">
            学校登录需先在电脑上运行 <strong>connect-pages.cmd</strong>，保持窗口开启。<a
              href="https://github.com/Lumina-2013/NewOJ#readme"
              target="_blank"
              rel="noopener noreferrer"
              >查看连接说明</a
            >
          </p>
          <label
            >用户名（学号）<input
              required
              v-model.trim="identity.user"
              placeholder="输入 LBOJ 学号"
              autocomplete="username"
          /></label>
          <label
            >密码<input
              type="password"
              required
              v-model="identity.password"
              placeholder="输入密码"
              autocomplete="current-password"
          /></label>
          <p>
            通过 {{ bridge.startsWith('https:') ? bridge : '本机服务' }} 连接 lboj.com.cn。学校仅提供
            HTTP，凭据和代码存在被截获的风险。请在可信网络使用，避免复用密码。
          </p>
          <button class="primary" :disabled="authBusy">
            <LoaderCircle v-if="authBusy" class="spin" />{{ authBusy ? '登录中…' : '登录并同步作业' }}
          </button>
        </form>
        <template v-else-if="modal === 'assignments'">
          <div class="sync" v-if="user">
            <input v-model="search" placeholder="搜索比赛或作业" /><button
              class="icon"
              :disabled="syncing"
              title="重新同步"
              @click="sync()"
            >
              <RefreshCw :class="{ spin: syncing }" />
            </button>
          </div>
          <p v-if="syncing">同步作业中 {{ page }} / {{ pages }}</p>
          <p v-if="syncError" class="bad">{{ syncError }}</p>
          <div class="rows">
            <button v-if="!search" class="row" @click="choose(demo)">
              <BookOpen />{{ demo.title }}<small>示例</small><ChevronRight />
            </button>
            <button v-for="item in visible" class="row" :key="item.cid" @click="choose(item)">
              <span>{{ item.title }}</span><small>{{ item.state }}</small
              ><ChevronRight />
            </button>
            <p v-if="user && !syncing && !visible.length">没有匹配的作业</p>
          </div>
          <button v-if="!user" class="primary full" @click="open('login')">登录 LBOJ 同步学校作业</button>
        </template>
        <template v-else-if="modal === 'questions'">
          <p>{{ selected.title }} · {{ questions.length }} 题</p>
          <div class="rows">
            <button
              v-for="(item, i) in questions"
              :key="item.pid"
              class="row question-row"
              :aria-current="item.cid === problem.cid && item.pid === problem.pid ? 'true' : undefined"
              :disabled="loading"
              @click="change(i, true)"
            >
              <b>{{ letter(i) }}</b><span>{{ item.title }}</span>
              <small v-if="item.cid !== 'demo'" class="verdict" :class="progress[item.cid + '/' + item.pid]">
                <CheckCircle2 v-if="progress[item.cid + '/' + item.pid] === 'ac'" />
                <CircleAlert v-else-if="progress[item.cid + '/' + item.pid] === 'failed'" />
                {{ statusNames[progress[item.cid + '/' + item.pid] || 'loading'] }}
              </small>
              <small v-else-if="item.cid === problem.cid && item.pid === problem.pid">当前</small>
              <ChevronRight />
            </button>
            <p v-if="!questions.length && !loading && !error">没有可读取的题目，比赛可能未开放或需要权限。</p>
          </div>
          <div v-if="loading" class="empty"><LoaderCircle class="spin" />加载中…</div>
        </template>
        <template v-else-if="modal === 'profile'">
          <h3>{{ user }}</h3>
          <div class="settings">
            <label
              >排名 <b>{{ stats.rank ?? '—' }}</b></label
            ><label
              >积分 <b>{{ stats.points ?? '—' }}</b></label
            ><label
              >已通过 <b>{{ stats.solved ?? '—' }}</b></label
            >
          </div>
          <p>未读取到的数据以横线显示。退出后代码草稿仍保存在本机。</p>
          <button class="run" @click="logout"><LogOut />退出登录</button>
        </template>
        <template v-else-if="modal === 'reset' || modal === 'submit'">
          <p v-if="modal === 'reset'">将当前代码恢复为初始内容，这会替换已保存的草稿。</p>
          <p v-else-if="!compiler">{{ error ? '' : '正在核对学校题号和语言…' }}</p>
          <p v-else>
            以 {{ user }} 提交至 {{ assignment.title }} / {{ letter(idx) }}. {{ problem.title }}（{{
              compiler
            }}）。提交将计入学校评测记录。
          </p>
          <div class="actions">
            <button class="run" @click="close">取消</button
            ><button
              class="primary"
              :disabled="modal === 'submit' && !compiler"
              @click="modal === 'reset' ? discard() : judge()"
            >
              {{ modal === 'reset' ? '重置' : '提交至 LBOJ' }}
            </button>
          </div>
        </template>
        <p v-if="error" class="bad" role="alert">{{ error }}</p>
      </div>
    </dialog>
    <Transition
      ><div role="status" class="toast" v-if="message">{{ message }}</div></Transition
    >
  </div>
</template>
