<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import {
  CalendarDays,
  BookOpen,
  Bookmark,
  ArrowRight,
  ChevronLeft,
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
import { letter, localDay } from './session'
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
  'days',
  'favorites',
  'stars',
  'loading',
  'motion',
  'pins',
])
const emit = defineEmits(['resume', 'open', 'select', 'sync', 'favorite', 'back', 'pin'])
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
const offset = ref(0)
const month = computed(() => new Date(now.value.getFullYear(), now.value.getMonth() + offset.value, 1))
const calendar = computed(() => {
  const y = month.value.getFullYear(),
    m = month.value.getMonth(),
    start = (month.value.getDay() + 6) % 7
  const count = new Date(y, m + 1, 0).getDate()
  return Array.from({ length: Math.max(35, Math.ceil((start + count) / 7) * 7) }, (_, i) => {
    const d = new Date(y, m, i + 1 - start)
    return {
      day: d.getDate(),
      outside: d.getMonth() !== m,
      today: localDay(d) === localDay(now.value),
      practiced: props.days.includes(localDay(d)),
    }
  })
})
const total = computed(() => calendar.value.filter((d) => !d.outside && d.practiced).length)
const query = ref(''),
  ongoing = ref(false),
  scroller = ref(),
  input = ref()
const school = computed(() => !!props.user && !props.stars)
const last = computed(() => props.recent[0])
const rows = computed(() => {
  if (props.stars) return props.favorites.filter((r) => match(r.title + ' ' + r.task.title, query.value))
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
  offset.value = 0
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
            {{ last ? '继续练习' : school ? '查看作业' : '开始练习' }}<ArrowRight />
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
          <section class="paper">
            <div class="paper-head">
              <h3><Clock3 />最近练习</h3>
            </div>
            <button
              v-for="r in recent.slice(0, 3)"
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
            <template v-if="!recent.length">
              <div class="side-hint">打开过的题目会保留在这里。</div>
              <button class="shortcut" @click="emit('open', 'assignments')">
                <BookOpen />浏览比赛作业<ArrowRight />
              </button>
            </template>
          </section>
          <section class="paper cal">
            <div class="paper-head">
              <h3><CalendarDays />练习日历</h3>
              <div class="spacer"></div>
              <button class="icon" title="上个月" @click="offset--"><ChevronLeft /></button>
              <button class="month" title="回到本月" @click="offset = 0">
                {{ month.getFullYear() }} 年 {{ month.getMonth() + 1 }} 月
              </button>
              <button class="icon" title="下个月" @click="offset++" :disabled="offset >= 0">
                <ChevronRight />
              </button>
            </div>
            <div class="day-grid">
              <small v-for="d in '一二三四五六日'" :key="d">{{ d }}</small>
              <span
                v-for="(d, i) in calendar"
                :key="i"
                :class="{ outside: d.outside, today: d.today, practiced: d.practiced }"
                :title="d.practiced ? '有练习记录' : ''"
                >{{ d.day }}</span
              >
            </div>
            <div class="cal-footer">
              <span></span>{{ offset === 0 ? '本月' : '当月' }}已练习 <b>{{ total }}</b> 天
            </div>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>
