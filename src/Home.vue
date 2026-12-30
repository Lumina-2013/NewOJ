<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import {
  CalendarDays,
  BookOpen,
  Bookmark,
  ArrowRight,
  LibraryBig,
  SquareTerminal,
  FolderOpen,
  ArrowUpRight,
  ListChecks,
  ChevronRight,
  Clock3,
  RefreshCw,
  Search,
  Dices,
  LoaderCircle,
  CodeXml,
  Pin,
  ListFilter,
} from 'lucide-vue-next'
import { letter } from './session'
import { parseId } from './problemBank'
import { idOf, sampleRows, match, live, orderTasks } from './library'
import Cover from './Cover.vue'
import './home.css'

const props = defineProps([
  'active',
  'dark',
  'user',
  'items',
  'syncing',
  'syncError',
  'recent',
  'api',
  'progress',
  'favorites',
  'stars',
  'loading',
  'motion',
  'pins',
])
const emit = defineEmits(['resume', 'open', 'select', 'sync', 'favorite', 'back', 'pin', 'solve', 'import'])
const now = ref(new Date())
let interval
onMounted(() => {
  interval = setInterval(() => (now.value = new Date()), 60000)
})
onBeforeUnmount(() => clearInterval(interval))
const greeting = computed(() => {
  const h = now.value.getHours()
  return h < 5 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好'
})
const date = computed(
  () =>
    now.value.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' }) +
    ' · ' +
    now.value.toLocaleDateString('zh-CN', { weekday: 'long' })
)
const number = ref('')
const validId = computed(() => parseId(number.value))
function jump() {
  if (validId.value) emit('solve', validId.value)
  else if (!number.value.trim()) emit('open', 'bank')
}

// Suggest a task using school progress, including on a different computer.
// Fetch one active assignment only. A failed or incomplete progress response
// must not be presented as an unattempted problem.
const activeTask = computed(() => orderTasks(props.items.filter(live), props.pins)[0])
const suggestion = ref(null)
const nextProblem = computed(() => {
  const group = suggestion.value
  if (!group || group.task.cid !== activeTask.value?.cid) return null
  const state = (item) => props.progress[idOf(item)] || group.progress[item.pid]
  const row =
    group.rows.find((item) => state(item) === 'failed') || group.rows.find((item) => state(item) === 'none')
  return row ? { ...row, task: group.task, retry: state(row) === 'failed' } : null
})
let version = 0
watch(
  [() => props.user, () => props.active, () => props.stars, () => props.syncing, activeTask],
  async ([user, active, stars, syncing, task]) => {
    const request = ++version
    if (!user || syncing || !task) {
      suggestion.value = null
      return
    }
    if (!active || stars || suggestion.value?.task === task) return
    try {
      const rows = await props.api('questions', { cid: task.cid })
      if (request !== version || !rows.length) return
      const progress = await props.api('progress', { cid: task.cid })
      if (request === version) suggestion.value = { task, rows, progress }
    } catch {
      if (request === version) suggestion.value = null
    }
  },
  { immediate: true }
)
const query = ref(''),
  ongoing = ref(false),
  scroller = ref(),
  input = ref()
const school = computed(() => !!props.user && !props.stars)
const last = computed(() => props.recent[0])
const rows = computed(() => {
  if (props.stars)
    return props.favorites.filter((r) => match(r.title + ' ' + r.task.title + ' ' + r.pid, query.value))
  if (!props.user) return sampleRows.filter((r) => match(r.title + ' ' + r.topic, query.value))
  return orderTasks(
    props.items.filter((r) => (!ongoing.value || live(r)) && match(r.title + ' ' + r.cid, query.value)),
    props.pins
  ).slice(0, 8)
})
const marked = computed(() => new Set(props.favorites.map(idOf)))
function resetSearch() {
  query.value = ''
  ongoing.value = false
}
function begin() {
  if (last.value) emit('resume', last.value)
  else if (school.value && nextProblem.value) emit('resume', nextProblem.value)
  else if (school.value) emit('open', 'assignments')
  else emit('resume', sampleRows[0])
}
function random() {
  const options = rows.value.filter((r) => idOf(r) !== idOf(last.value || {}))
  emit('resume', options[Math.floor(Math.random() * options.length)] || rows.value[0])
}
watch([() => props.stars, () => props.user], () => {
  query.value = ''
  ongoing.value = false
  number.value = ''
  scroller.value?.scrollTo(0, 0)
})
defineExpose({
  search: () => {
    input.value?.focus()
    input.value?.select()
  },
})
</script>
<template>
  <div class="home-scroll" ref="scroller" role="main">
    <div class="hub" :class="{ 'in-view': active }">
      <Cover v-if="!stars" :dark="dark" :active="active" :motion="motion">
        <div class="eyebrow"><CalendarDays />{{ date }}</div>
        <h1>{{ greeting }}，{{ last ? '继续写题吧' : '来写题吧' }}<b>！</b></h1>
        <div class="actions">
          <button class="go" :disabled="loading" @click="begin">
            {{ last ? '继续练习' : school ? (nextProblem ? '继续作业' : '查看作业') : '开始练习'
            }}<ArrowRight />
          </button>
          <button v-if="last" class="sub-go truncate" @click="begin" :title="last.title">
            {{ last.title }}
          </button>
          <button v-else-if="!user" class="sub-go" @click="emit('open', 'login')">
            登录同步作业<ChevronRight />
          </button>
          <span v-else class="sub-go">{{ items.filter(live).length }} 项进行中</span>
        </div>
      </Cover>
      <div class="hub-grid">
        <section class="paper">
          <div class="paper-head">
            <h3>
              <Bookmark v-if="stars" /><BookOpen v-else-if="school" /><CodeXml v-else />{{
                stars ? '我的收藏' : school ? '比赛作业' : '基础算法练习'
              }}
            </h3>
            <span class="count">{{
              stars ? favorites.length : school ? items.length : sampleRows.length
            }}</span>
            <div class="spacer"></div>
            <button v-if="school" class="quiet" @click="emit('open', 'assignments')">
              查看全部<ChevronRight />
            </button>
            <button v-else class="quiet" @click="random" :disabled="!rows.length || loading">
              <Dices />随机一题
            </button>
          </div>
          <div class="tools" v-if="school || stars">
            <div class="find">
              <Search /><input
                type="search"
                v-model="query"
                ref="input"
                :placeholder="stars ? '搜索题目或作业' : '搜索作业名称或编号'"
              /><kbd v-if="!query">Ctrl K</kbd>
            </div>
            <button v-if="school" class="quiet" :class="{ on: ongoing }" @click="ongoing = !ongoing">
              <ListFilter />进行中
            </button>
            <button v-if="school" class="icon" title="同步作业" :disabled="syncing" @click="emit('sync')">
              <RefreshCw :class="{ spin: syncing }" />
            </button>
          </div>
          <div v-if="school && syncError" class="inline-error">{{ syncError }}</div>
          <div v-for="r in rows" :key="school ? r.cid : idOf(r)" class="entryline">
            <button
              class="openline"
              @click="school ? emit('select', r) : emit('resume', r)"
              :disabled="!school && loading"
            >
              <span v-if="school" class="task-id">#{{ r.cid }}</span>
              <span v-else-if="!stars" class="letter-box">{{ letter(r.index) }}</span>
              <span class="line-name"
                ><strong>{{ r.title }}</strong
                ><small v-if="stars" class="truncate">{{ r.task.title }}</small></span
              >
              <span v-if="school && r.state" class="task-state" :class="{ live: live(r) }">{{
                r.state
              }}</span>
              <span v-else-if="!stars" class="topic">{{ r.topic }}</span>
              <ChevronRight class="go-icon" />
            </button>
            <button
              v-if="school"
              class="icon fav"
              :class="{ kept: pins.includes(r.cid) }"
              @click="emit('pin', r.cid)"
              :title="pins.includes(r.cid) ? '取消置顶' : '置顶作业'"
            >
              <Pin />
            </button>
            <button
              v-else
              class="icon fav"
              :class="{ kept: marked.has(idOf(r)) }"
              @click="emit('favorite', r)"
              :title="marked.has(idOf(r)) ? '取消收藏' : '收藏题目'"
            >
              <Bookmark />
            </button>
          </div>
          <div class="absent" v-if="!rows.length">
            <LoaderCircle v-if="school && syncing" class="spin" /><Bookmark
              v-else-if="stars && !favorites.length"
            /><Search v-else />
            {{
              school && syncing
                ? '正在同步作业…'
                : stars && !favorites.length
                  ? '在题目旁点击书签，就能在这里找到它。'
                  : query || ongoing
                    ? '没有符合条件的结果'
                    : '暂无可见作业'
            }}
            <button class="quiet" v-if="query || ongoing" @click="resetSearch">清空筛选</button>
            <button class="quiet" v-else-if="stars" @click="emit('open', 'assignments')">
              浏览题目<ArrowRight />
            </button>
          </div>
        </section>
        <div class="rail">
          <section class="paper launch-pad">
            <div class="paper-head">
              <h3><LibraryBig />题号直达</h3>
              <div class="spacer"></div>
              <button class="quiet" @click="emit('open', 'bank')">浏览题库<ChevronRight /></button>
            </div>
            <form class="find jump-form" @submit.prevent="jump">
              <b>#</b
              ><input
                type="search"
                inputmode="numeric"
                v-model="number"
                placeholder="输入 LBOJ 题号"
                aria-label="输入 LBOJ 题号"
                maxlength="14"
                autocomplete="off"
              />
              <button
                type="submit"
                title="打开题目"
                :disabled="loading || (!!number.trim() && !validId)"
                aria-label="打开题目"
              >
                <ArrowRight />
              </button>
            </form>
            <p v-if="number.trim() && !validId" class="jump-tip">请输入数字题号，例如 1000。</p>
            <button class="tool-line" :disabled="loading" @click="emit('open', 'local')">
              <SquareTerminal /><span>本地调试</span><small>C / C++</small><ArrowUpRight />
            </button>
          </section>
          <section class="paper suggested" v-if="nextProblem && school">
            <div class="paper-head">
              <h3><ListChecks />{{ nextProblem.retry ? '再试一次' : '下一道作业' }}</h3>
              <div class="spacer"></div>
              <button class="quiet" @click="emit('select', nextProblem.task)">看题单<ChevronRight /></button>
            </div>
            <button class="resume-line" @click="emit('resume', nextProblem)" :disabled="loading">
              <span class="line-name"
                ><strong class="truncate">{{ nextProblem.title }}</strong>
                <small class="truncate">{{ nextProblem.task.title }}</small></span
              ><ArrowRight />
            </button>
          </section>
          <button v-if="!recent.length" class="paper open-file" :disabled="loading" @click="emit('import')">
            <span class="file-emblem"><FolderOpen /></span>
            <span class="line-name"
              ><strong>打开代码文件</strong><small>也可拖入 .cpp 或 .c 文件调试</small></span
            >
            <ArrowUpRight />
          </button>
          <section v-else class="paper recent-sheet">
            <div class="paper-head">
              <h3><Clock3 />最近练习</h3>
              <span class="local-note">本机</span>
              <button
                class="icon"
                title="在本地调试中打开文件"
                aria-label="打开代码文件"
                :disabled="loading"
                @click="emit('import')"
              >
                <FolderOpen />
              </button>
            </div>
            <button
              v-for="r in recent.slice(0, nextProblem ? 3 : 4)"
              class="resume-line"
              :key="idOf(r)"
              :disabled="loading"
              @click="emit('resume', r)"
            >
              <span class="line-name"
                ><strong class="truncate">{{ r.title }}</strong
                ><small class="truncate">{{ r.task.title }}</small></span
              ><ArrowRight />
            </button>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>
