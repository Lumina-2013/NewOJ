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
  Flame,
  Trophy,
  LoaderCircle,
  CodeXml,
} from 'lucide-vue-next'
import { demo, examples } from './examples'
import { letter, localDay } from './session'
import Vista from './Vista.vue'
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
])
const emit = defineEmits(['resume', 'open', 'select', 'sync', 'favorite', 'back'])
const now = ref(new Date())
const twilight = ref(props.dark)
const vista = ref()
watch(
  () => props.dark,
  (dark) => (twilight.value = dark)
)
let interval
onMounted(() => {
  interval = setInterval(() => (now.value = new Date()), 60000)
})
onBeforeUnmount(() => clearInterval(interval))
const greeting = computed(() => {
  const hour = now.value.getHours()
  return hour < 5 ? '夜深了' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好'
})
const date = computed(
  () =>
    now.value.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }) +
    ' · ' +
    now.value.toLocaleDateString('zh-CN', { weekday: 'long' })
)
const demoRows = examples.map(({ cid, pid, title, level }, i) => ({
  cid,
  pid,
  title,
  level,
  task: demo,
  topic: ['前缀和', '基础运算', '数组遍历', '栈', '双指针', '滑动窗口'][i],
}))
const recent = computed(() => props.recent[0])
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
const query = ref(''),
  filter = ref('全部'),
  size = ref(10),
  scroller = ref()
const school = computed(() => props.user && !props.stars)
const showFilter = computed(() => school.value || props.stars)
const setTitle = computed(() => (props.stars ? '我的收藏' : school.value ? '比赛作业' : '基础算法练习'))
const records = computed(() => {
  const rows = props.stars ? props.favorites : school.value ? props.items : demoRows
  return rows.filter(
    (item) =>
      (item.title + item.cid).toLowerCase().includes(query.value.trim().toLowerCase()) &&
      (!school.value ||
        filter.value === '全部' ||
        (filter.value === '进行中' ? /运行中|进行中|已开始/.test(item.state) : /结束/.test(item.state)))
  )
})
watch(
  () => [props.stars, props.user],
  () => {
    query.value = ''
    filter.value = '全部'
    scroller.value.scrollTop = 0
  }
)
watch([filter, query], () => (size.value = 10))
function saved(row) {
  return props.favorites.some((x) => x.cid === row.cid && x.pid === row.pid)
}
function launch() {
  if (recent.value) return emit('resume', recent.value)
  if (!props.user) return emit('resume', demoRows[0])
  if (props.items.length) return emit('select', props.items[0])
  emit('open', 'assignments')
}
</script>
<template>
  <div ref="scroller" class="home-scroll" role="main">
    <div class="dashboard">
      <div
        class="welcome"
        :class="{ twilight }"
        @pointermove="vista?.look($event)"
        @pointerleave="vista?.rest()"
      >
        <Vista ref="vista" :night="twilight" @toggle="twilight = !twilight" />
        <div class="greeting">
          <div class="today"><CalendarDays />{{ date }}</div>
          <h1>{{ greeting }}，{{ recent ? '欢迎回来' : '来写题吧' }}<span>！</span></h1>
          <div class="welcome-line">
            <button class="primary ts-button" :disabled="loading" @click="launch">
              {{ recent ? '继续写题' : user ? '进入作业' : '开始练习' }}
              <LoaderCircle v-if="loading" class="spin" /><ArrowRight v-else />
            </button>
            <span class="last-item" v-if="recent || user">{{ recent?.title || items[0]?.title }}</span>
            <button v-else class="login-link" @click="$emit('open', 'login')">
              登录同步作业 <ChevronRight />
            </button>
          </div>
        </div>
      </div>
      <div class="home-grid">
        <section class="home-card collection" :key="setTitle">
          <div class="home-title">
            <h3><Bookmark v-if="stars" /><BookOpen v-else />{{ setTitle }}</h3>
            <small v-if="!showFilter" class="example-label">示例</small>
            <small v-else>{{ records.length }}</small>
            <div class="spacer"></div>
            <label class="home-search" v-if="showFilter"
              ><Search /><input
                type="search"
                aria-label="搜索"
                v-model="query"
                :placeholder="stars ? '搜索收藏' : '搜索作业'"
            /></label>
            <button v-if="school" title="同步作业" class="icon" @click="$emit('sync')" :disabled="syncing">
              <RefreshCw :class="{ spin: syncing }" />
            </button>
            <button v-if="!showFilter" class="all-tasks" @click="$emit('open', 'assignments')">
              比赛作业 <ChevronRight />
            </button>
          </div>
          <div class="home-filter" v-if="school">
            <button
              v-for="f in ['全部', '进行中', '已结束']"
              :key="f"
              :class="{ chosen: filter === f }"
              @click="filter = f"
            >
              {{ f }}
            </button>
          </div>
          <p v-if="syncError && school" class="bad">{{ syncError }}</p>
          <div v-if="!records.length" class="empty home-empty">
            <LoaderCircle v-if="school && syncing" class="spin" />
            <template v-else-if="stars && !query"
              ><Bookmark />点击题目旁的书签即可收藏<button class="run" @click="$emit('back')">
                返回首页
              </button></template
            >
            <span v-else>没有找到匹配的{{ stars ? '收藏' : '作业' }}</span>
          </div>
          <div v-else class="entries" :key="filter">
            <div
              class="entry"
              v-for="(r, i) in records.slice(0, size)"
              :key="r.cid + '-' + r.pid"
              :style="{ '--i': Math.min(i, 7) }"
            >
              <button
                class="entry-open"
                :disabled="loading"
                @click="school ? $emit('select', r) : $emit('resume', r)"
              >
                <span class="initial" v-if="school" :class="{ contest: /赛|模拟/.test(r.title) }"
                  ><Trophy v-if="/赛|模拟/.test(r.title)" /><BookOpen v-else
                /></span>
                <span class="initial" v-else-if="stars"><CodeXml /></span>
                <span class="initial" v-else>{{ letter(i) }}</span>
                <span class="entry-name"
                  >{{ r.title }}<small v-if="stars">{{ r.task.title }}</small></span
                >
                <span v-if="r.topic" class="topic">{{ r.topic }}</span>
                <span v-if="r.level" class="difficulty" :class="{ medium: r.level === '中等' }">{{
                  r.level
                }}</span>
                <span
                  v-if="school && r.state"
                  class="state"
                  :class="{ live: /运行中|进行中|已开始/.test(r.state) }"
                  >{{ r.state }}</span
                >
                <ChevronRight v-if="school" class="more" />
              </button>
              <button
                class="icon star"
                v-if="!school"
                :class="{ marked: saved(r) }"
                :title="saved(r) ? '取消收藏' : '收藏题目'"
                @click="$emit('favorite', r)"
              >
                <Bookmark />
              </button>
            </div>
            <button v-if="size < records.length" @click="size += 20" class="load-more">显示更多</button>
          </div>
        </section>
        <aside>
          <section class="home-card calendar-card">
            <div class="home-title">
              <h3><CalendarDays />练习日历</h3>
              <div class="spacer"></div>
              <button class="icon" title="上个月" @click="offset--"><ChevronLeft /></button>
              <button class="month" title="回到本月" @click="offset = 0">
                {{ month.getFullYear() }}.{{ String(month.getMonth() + 1).padStart(2, '0') }}
              </button>
              <button class="icon" title="下个月" @click="offset++"><ChevronRight /></button>
            </div>
            <div class="calendar weeks">
              <span v-for="d in '一二三四五六日'" :key="d">{{ d }}</span>
            </div>
            <div class="calendar dates" :key="offset">
              <span v-for="(d, i) in calendar" :key="i" :class="d"
                ><b>{{ d.day }}</b></span
              >
            </div>
            <div class="streak" title="在此设备编辑或运行代码的天数">
              <Flame />{{ offset ? '所选月份' : '本月' }}已练习
              <b>{{ calendar.filter((d) => !d.outside && d.practiced).length }}</b> 天
            </div>
          </section>
          <section v-if="recent" class="home-card recent">
            <div class="home-title">
              <h3><Clock3 />最近练习</h3>
            </div>
            <button
              v-for="r in props.recent.slice(0, 3)"
              :key="r.cid + '-' + r.pid"
              :disabled="loading"
              @click="$emit('resume', r)"
            >
              <span>{{ r.title }}</span><ArrowRight />
            </button>
          </section>
        </aside>
      </div>
    </div>
  </div>
</template>
