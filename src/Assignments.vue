<script setup>
import { computed, ref, watch, nextTick } from 'vue'
import {
  BookOpen,
  Trophy,
  Search,
  RefreshCw,
  ChevronRight,
  CheckCircle2,
  CircleAlert,
  LoaderCircle,
  ArrowRight,
  Pin,
  Bookmark,
  ListChecks,
  CircleDashed,
  ChevronLeft,
} from 'lucide-vue-next'
import { demo } from './examples'
import { letter, read, write } from './session'
import { statusNames } from './progress'
import { sampleRows, match, orderTasks, idOf, live } from './library'
import Cover from './Cover.vue'
import Standings from './Standings.vue'
const props = defineProps([
  'active',
  'user',
  'items',
  'syncing',
  'syncError',
  'questions',
  'selected',
  'progress',
  'loading',
  'dark',
  'motion',
  'favorites',
  'api',
  'pins',
  'questionError',
])
const emit = defineEmits(['select', 'question', 'login', 'sync', 'demo', 'favorite', 'pin'])
const query = ref(''),
  filter = ref('全部'),
  q = ref(''),
  status = ref('全部'),
  tab = ref('题目')
const input = ref(),
  problemInput = ref(),
  tasks = ref(),
  pane = ref(),
  scroll = ref(),
  taskBody = ref(),
  narrowDetail = ref(false)
const stateOf = (r) => props.progress[idOf(r)] || 'loading'
const visible = computed(() =>
  props.user
    ? orderTasks(
        props.items.filter((r) => {
          if (filter.value === '进行中' && !live(r)) return false
          if (filter.value === '已结束' && !/结束/.test(r.state)) return false
          if (filter.value === '置顶' && !props.pins.includes(r.cid)) return false
          return match(r.title + ' ' + r.cid, query.value)
        }),
        props.pins
      )
    : [demo]
)
const current = computed(() => (props.user ? props.items.find((r) => r.cid === props.selected.cid) : demo))
const rows = computed(() =>
  !props.user
    ? sampleRows
    : !current.value
      ? []
      : props.questions.map((r, index) => ({ ...r, index, task: current.value }))
)
const passed = computed(() => rows.value.filter((r) => stateOf(r) === 'ac').length)
const starred = computed(() => new Set(props.favorites.map(idOf)))
const matches = computed(() =>
  rows.value.filter((r) => {
    if (status.value === '待完成' && stateOf(r) === 'ac') return false
    if (status.value === '未通过' && stateOf(r) !== 'failed') return false
    if (status.value === '已通过' && stateOf(r) !== 'ac') return false
    if (status.value === '收藏' && !starred.value.has(idOf(r))) return false
    return match(r.title + ' ' + letter(r.index) + ' ' + r.pid, q.value)
  })
)
const toSolve = computed(() =>
  matches.value.find((r) => r.cid === 'demo' || !['ac', 'pending', 'loading'].includes(stateOf(r)))
)
function clear() {
  query.value = ''
  filter.value = '全部'
}
function clearProblems() {
  q.value = ''
  status.value = '全部'
}
function start(r) {
  if (r && !props.loading) props.user ? emit('question', r.index) : emit('demo', r)
}
function select(item, force = false) {
  if (!item) return
  narrowDetail.value = true
  if (!props.user) return
  if (!force && item.cid === props.selected.cid && (props.questions.length || props.loading)) return
  clearProblems()
  tab.value = '题目'
  write('last-task-' + props.user, item.cid)
  emit('select', item)
}
async function focusSelected() {
  await nextTick()
  const row = tasks.value?.querySelector('.chosen')
  if (row && tasks.value) {
    const box = tasks.value.getBoundingClientRect(),
      rect = row.getBoundingClientRect()
    if (rect.top < box.top || rect.bottom > box.bottom) tasks.value.scrollTop += rect.top - box.top - 6
  }
}
function reveal(item) {
  clear()
  tab.value = '题目'
  clearProblems()
  select(item)
  focusSelected()
  scroll.value?.scrollTo(0, 0)
}
async function search() {
  narrowDetail.value = false
  await nextTick()
  const field = props.user ? input.value : problemInput.value
  field?.focus()
  field?.select()
}
function focusPane() {
  pane.value?.scrollIntoView({
    behavior: props.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant',
    block: 'start',
  })
}
function refreshTasks() {
  emit('sync')
  if (current.value) select(current.value, true)
}
function pick(row) {
  select(row)
  focusPane()
}
function switchTab(value) {
  tab.value = value
  focusPane()
}
function showRank() {
  tab.value = '排行榜'
  narrowDetail.value = true
  nextTick(focusPane)
}
defineExpose({ reveal, search, showRank })
watch(
  () => props.user,
  () => {
    clear()
    clearProblems()
    tab.value = '题目'
    narrowDetail.value = false
    scroll.value?.scrollTo(0, 0)
  }
)
watch(
  [() => props.active, () => props.items.length, () => props.syncing],
  ([active, count, syncing]) => {
    if (!active || !props.user || !count) return
    if (current.value) {
      if (!props.questions.length && !props.loading && !props.questionError) select(current.value, true)
      return
    }
    const saved = read('last-task-' + props.user, '')
    const savedTask = props.items.find((r) => r.cid === saved)
    if (saved && !savedTask && syncing) return
    select(savedTask || visible.value[0] || props.items[0])
    narrowDetail.value = false
    focusSelected()
  },
  { immediate: true }
)
watch([query, filter], () => {
  tasks.value?.scrollTo(0, 0)
})
watch([q, status, () => props.selected.cid], () => {
  taskBody.value?.scrollTo(0, 0)
})
watch(
  () => props.selected.cid,
  () => {
    clearProblems()
    tab.value = '题目'
  }
)
function jump() {
  if (!props.user) return emit('login')
  narrowDetail.value = false
  nextTick(focusPane)
  input.value?.focus({ preventScroll: true })
}
</script>
<template>
  <div class="home-scroll assignments-page" role="main" ref="scroll">
    <div class="hub" :class="{ 'in-view': active }">
      <Cover contest :dark="dark" :active="active" :motion="motion">
        <div class="eyebrow">
          <Trophy />{{ user ? 'LBOJ  ·  ' + items.length + ' 项作业' : 'LBOJ  ·  练习中心' }}
        </div>
        <h1>比赛与作业</h1>
        <div class="actions">
          <button class="go" @click="jump">
            {{ user ? '查找作业' : '登录同步作业' }}<Search v-if="user" /><ArrowRight v-else />
          </button>
          <span class="sub-go">{{
            user ? items.filter(live).length + ' 项进行中' : '可先体验本地题单'
          }}</span>
        </div>
      </Cover>
      <div class="inline-error" v-if="syncError">{{ syncError }}</div>
      <div
        class="workspace-list paper"
        :class="{ 'show-detail': narrowDetail, 'local-list': !user }"
        ref="pane"
      >
        <section class="catalogue" v-if="user">
          <div class="paper-head">
            <h3><BookOpen />作业列表</h3>
            <span class="count">{{ visible.length }}</span>
            <div class="spacer"></div>
            <button class="icon" title="重新同步" :disabled="syncing" @click="refreshTasks">
              <RefreshCw :class="{ spin: syncing }" />
            </button>
          </div>
          <div class="find">
            <Search /><input
              ref="input"
              type="search"
              v-model="query"
              placeholder="名称或编号"
              aria-label="搜索作业"
              @keydown.enter="select(visible[0])"
            /><kbd v-if="!query">Ctrl K</kbd>
          </div>
          <div class="options">
            <button
              v-for="f in ['全部', '进行中', '已结束', '置顶']"
              :key="f"
              :aria-pressed="filter === f"
              @click="filter = f"
            >
              {{ f }}
            </button>
          </div>
          <div class="task-scroll" ref="tasks">
            <div
              v-for="r in visible"
              :key="r.cid"
              class="task-line"
              :class="{ chosen: r.cid === current?.cid }"
            >
              <button class="pick-task" :aria-current="r.cid === current?.cid" @click="pick(r)">
                <strong>{{ r.title }}</strong>
                <small
                  ><span class="task-id">#{{ r.cid }}</span
                  ><span v-if="r.state" class="task-state" :class="{ live: live(r) }">{{
                    r.state
                  }}</span></small
                >
              </button>
              <button
                class="icon fav"
                :class="{ kept: pins.includes(r.cid) }"
                @click="emit('pin', r.cid)"
                :title="pins.includes(r.cid) ? '取消置顶' : '置顶作业'"
              >
                <Pin />
              </button>
            </div>
            <div v-if="!visible.length" class="absent">
              {{ syncing ? '同步中…' : query || filter !== '全部' ? '没有符合条件的作业' : '暂无可见作业' }}
              <button v-if="query || filter !== '全部'" class="quiet" @click="clear">清空筛选</button>
            </div>
          </div>
        </section>
        <section v-if="current" class="exercise">
          <div class="exercise-title">
            <button v-if="user" class="icon back-tasks" title="作业列表" @click="narrowDetail = false">
              <ChevronLeft />
            </button>
            <div class="task-heading">
              <h3>{{ current.title }}</h3>
              <small v-if="user"
                ><span class="task-id">#{{ current.cid }}</span
                ><span v-if="current.state" class="task-state" :class="{ live: live(current) }">{{
                  current.state
                }}</span>
                <span v-if="rows.length">{{ passed }} / {{ rows.length }} 已通过</span>
                <i v-if="rows.length" class="ratio"
                  ><i :style="{ width: (passed * 100) / rows.length + '%' }"></i
                ></i>
              </small>
              <small v-else>本地示例 · 共 {{ rows.length }} 题</small>
            </div>
            <div class="spacer"></div>
            <button
              v-if="toSolve && tab === '题目'"
              class="quiet on"
              :disabled="loading"
              @click="start(toSolve)"
            >
              {{ user ? '下一道待做' : '开始练习' }}<ArrowRight />
            </button>
          </div>
          <div class="view-tabs" v-if="user">
            <button v-for="t in ['题目', '排行榜']" :key="t" @click="switchTab(t)" :aria-pressed="tab === t">
              <ListChecks v-if="t === '题目'" /><Trophy v-else />{{ t }}
            </button>
          </div>
          <Standings
            v-if="tab === '排行榜' && user"
            :key="current.cid"
            :cid="current.cid"
            :api="api"
            :user="user"
          />
          <template v-else>
            <div class="tools">
              <div class="find">
                <Search /><input
                  type="search"
                  ref="problemInput"
                  v-model="q"
                  aria-label="搜索题目"
                  placeholder="搜索题目或题号"
                  @keydown.enter="start(matches[0])"
                />
              </div>
              <div class="options">
                <button
                  v-for="s in user ? ['全部', '待完成', '未通过', '已通过', '收藏'] : ['全部', '收藏']"
                  :key="s"
                  :aria-pressed="status === s"
                  @click="status = s"
                >
                  {{ s }}
                </button>
              </div>
            </div>
            <div class="question-scroll" ref="taskBody">
              <div class="entryline" v-for="r in matches" :key="idOf(r)">
                <button class="openline" @click="start(r)" :disabled="loading">
                  <span class="letter-box" :class="stateOf(r)">{{ letter(r.index) }}</span>
                  <span class="line-name"
                    ><strong>{{ r.title }}</strong></span
                  >
                  <span v-if="user" class="result-tag" :class="stateOf(r)">
                    <CheckCircle2 v-if="stateOf(r) === 'ac'" /><CircleAlert
                      v-else-if="stateOf(r) === 'failed'"
                    /><LoaderCircle v-else-if="stateOf(r) === 'loading'" class="spin" /><CircleDashed
                      v-else
                    />{{ statusNames[stateOf(r)] }}
                  </span>
                  <span class="topic" v-else>{{ r.topic }}</span>
                  <ChevronRight class="go-icon" />
                </button>
                <button
                  class="icon fav"
                  :class="{ kept: starred.has(idOf(r)) }"
                  @click="emit('favorite', r)"
                  :title="starred.has(idOf(r)) ? '取消收藏' : '收藏题目'"
                >
                  <Bookmark />
                </button>
              </div>
              <div class="absent" v-if="!matches.length">
                <LoaderCircle v-if="loading" class="spin" />
                {{
                  loading
                    ? '正在读取题目…'
                    : questionError && user
                      ? questionError
                      : rows.length
                        ? '没有匹配的题目'
                        : '这项作业暂时没有可见题目'
                }}
                <button v-if="rows.length" class="quiet" @click="clearProblems">清空筛选</button>
                <button v-else-if="user && !loading" class="quiet" @click="select(current, true)">
                  重新加载
                </button>
              </div>
            </div>
          </template>
        </section>
        <div v-else class="absent">{{ syncing ? '正在同步作业…' : '从列表选择一项作业' }}</div>
      </div>
    </div>
  </div>
</template>
