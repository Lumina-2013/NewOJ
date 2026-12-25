<script setup>
import { computed, nextTick, ref, watch } from 'vue'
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
} from 'lucide-vue-next'
import { demo, examples } from './examples'
import { letter } from './session'
import { statusNames } from './progress'

const props = defineProps([
  'user',
  'items',
  'active',
  'syncing',
  'syncError',
  'selected',
  'questions',
  'progress',
  'loading',
])
const emit = defineEmits(['select', 'question', 'login', 'sync', 'demo'])
const query = ref('')
const filter = ref('全部')
const expanded = ref('')
const scroll = ref()
const limit = ref(30)
const live = (item) => /运行中|进行中|已开始/.test(item.state)
const matches = computed(() =>
  props.items.filter((item) => {
    if (filter.value === '进行中' && !live(item)) return false
    if (filter.value === '已结束' && !/结束/.test(item.state)) return false
    return (item.title + ' ' + item.cid).toLowerCase().includes(query.value.trim().toLowerCase())
  })
)
const status = (item) => props.progress[item.cid + '/' + item.pid] || 'loading'
const passed = computed(() => props.questions.filter((q) => status(q) === 'ac').length)
function clearFilters() {
  query.value = ''
  filter.value = '全部'
}
function toggle(item) {
  if (expanded.value === item.cid) return (expanded.value = '')
  expanded.value = item.cid
  emit('select', item)
}
async function reveal(item) {
  clearFilters()
  expanded.value = item.cid
  emit('select', item)
  await nextTick()
  limit.value = Math.max(limit.value, props.items.findIndex((row) => row.cid === item.cid) + 1)
  await nextTick()
  const row = scroll.value.querySelector('[aria-expanded=true]')
  if (row) {
    const distance = row.getBoundingClientRect().top - scroll.value.getBoundingClientRect().top
    scroll.value.scrollTop = scroll.value.scrollTop + distance - (props.items[0]?.cid === item.cid ? 190 : 16)
  }
}
defineExpose({ reveal })
watch(
  () => props.user,
  () => {
    query.value = expanded.value = ''
    filter.value = '全部'
    if (scroll.value) scroll.value.scrollTop = 0
  }
)
watch([filter, query], () => {
  limit.value = 30
})
watch(
  () => props.active,
  (active) => {
    if (active && expanded.value !== props.selected.cid) expanded.value = ''
  }
)
</script>
<template>
  <div ref="scroll" class="home-scroll assignments-page" role="main">
    <div class="dashboard" :class="{ arrived: active }">
      <div class="catalog-head">
        <h1>比赛作业</h1>
        <button v-if="!user" class="primary" @click="$emit('login')">登录同步作业 <ArrowRight /></button>
        <button v-else class="all-tasks" @click="$emit('demo', examples[0])">
          示例练习 <ChevronRight />
        </button>
      </div>
      <section class="home-card collection">
        <div v-if="user" class="home-title catalog-tools">
          <div class="home-filter">
            <button
              v-for="f in ['全部', '进行中', '已结束']"
              :key="f"
              :class="{ chosen: f === filter }"
              :aria-pressed="f === filter"
              @click="filter = f"
            >
              {{ f }}
            </button>
          </div>
          <small>{{ matches.length }} 项</small>
          <div class="spacer"></div>
          <label class="home-search"
            ><Search /><input
              type="search"
              v-model="query"
              placeholder="搜索名称或编号"
              aria-label="搜索比赛作业"
          /></label>
          <button class="icon" title="同步作业" :disabled="syncing" @click="$emit('sync')">
            <RefreshCw :class="{ spin: syncing }" />
          </button>
        </div>
        <div v-else class="home-title">
          <h3><BookOpen />{{ demo.title }}</h3>
          <small class="example-label">示例</small>
        </div>
        <p class="bad" v-if="user && syncError">{{ syncError }}</p>
        <div v-if="user" class="entries">
          <div v-if="!matches.length" class="empty home-empty">
            <LoaderCircle v-if="syncing" class="spin" />
            <template v-else
              >没有匹配的作业<button v-if="query || filter !== '全部'" class="run" @click="clearFilters">
                重置筛选
              </button></template
            >
          </div>
          <div class="task-group" v-for="item in matches.slice(0, limit)" :key="item.cid">
            <button
              class="entry-open"
              :aria-expanded="expanded === item.cid"
              :disabled="loading"
              @click="toggle(item)"
            >
              <span class="initial" :class="{ contest: /赛|模拟/.test(item.title) }"
                ><Trophy v-if="/赛|模拟/.test(item.title)" /><BookOpen v-else
              /></span>
              <span class="entry-name">{{ item.title }}</span>
              <span class="task-id">#{{ item.cid }}</span>
              <span class="state" :class="{ live: live(item) }">{{ item.state || '未知' }}</span>
              <ChevronRight class="more" />
            </button>
            <div v-if="expanded === item.cid && selected.cid === item.cid" class="inside">
              <p v-if="!questions.length">
                <LoaderCircle v-if="loading" class="spin" />
                {{ loading ? '正在加载题目' : '暂无可读取的题目' }}
              </p>
              <template v-else>
                <p>已通过 {{ passed }} / {{ questions.length }} 题</p>
                <button
                  class="row question-row"
                  v-for="(q, i) in questions"
                  :key="q.pid"
                  :disabled="loading"
                  @click="$emit('question', i)"
                >
                  <b>{{ letter(i) }}</b><span>{{ q.title }}</span>
                  <small class="verdict" :class="status(q)"
                    ><CheckCircle2 v-if="status(q) === 'ac'" /><CircleAlert v-if="status(q) === 'failed'" />{{
                      statusNames[status(q)]
                    }}</small
                  ><ChevronRight />
                </button>
              </template>
            </div>
          </div>
          <button v-if="matches.length > limit" class="load-more" @click="limit += 30">显示更多</button>
        </div>
        <div v-else class="entries">
          <button v-for="(q, i) in examples" :key="q.pid" class="entry-open" @click="$emit('demo', q)">
            <span class="initial">{{ letter(i) }}</span><span class="entry-name">{{ q.title }}</span>
            <span class="difficulty" :class="{ medium: q.level === '中等' }">{{ q.level }}</span><ChevronRight
              class="more"
            />
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
<style scoped>
.arrived {
  animation: landing 0.36s var(--ease) both;
}
.catalog-head,
.catalog-head button,
.inside p {
  display: flex;
  align-items: center;
  gap: 8px;
}
.catalog-head {
  justify-content: space-between;
  margin: 34px 0 20px;
}
.catalog-head h1 {
  font-size: 28px;
  letter-spacing: -0.8px;
}
.catalog-head .primary {
  min-height: 38px;
  padding: 0 14px;
}
.catalog-head .all-tasks {
  color: var(--accent);
  font-size: 14px;
}
.catalog-tools .home-filter {
  margin: 0;
}
.catalog-tools input[type='search'] {
  width: 220px;
}
.task-group,
.entries > .entry-open {
  border-bottom: 1px solid var(--rule);
}
.entry-open {
  width: 100%;
  transition: color 0.2s;
}
.entry-open:hover .more {
  color: var(--accent);
}
.entry-open[aria-expanded='true'] .more {
  transform: rotate(90deg);
  color: var(--accent);
}
.entry-open[aria-expanded='true'] .entry-name {
  color: var(--accent);
}
.entry-name {
  white-space: normal;
  overflow-wrap: anywhere;
}
.entry-open {
  min-height: 66px;
  height: auto;
  padding: 11px 0;
}
.task-id {
  font-size: 13px;
  color: var(--muted);
  margin-right: 4%;
  font-variant-numeric: tabular-nums;
}
.state {
  width: 74px;
}
.inside {
  padding: 2px 12px 12px 41px;
  animation: landing 0.25s var(--ease);
}
.inside p {
  font-size: 13px;
  padding: 6px 10px;
  color: var(--muted);
}
.inside .row {
  font-size: 14px;
  border-radius: 9px;
}
.task-group:last-child,
.entries > .entry-open:last-child {
  border: none;
}
@media (max-width: 660px) {
  .catalog-head {
    margin: 20px 0 15px;
  }
  .catalog-head h1 {
    font-size: 22px;
  }
  .catalog-tools {
    flex-wrap: wrap;
    height: auto;
    padding: 14px 0;
  }
  .catalog-tools .home-filter {
    width: 100%;
  }
  .catalog-tools .spacer,
  .task-id {
    display: none;
  }
  .catalog-tools .home-search {
    flex: 1;
  }
  .catalog-tools input[type='search'] {
    width: 100%;
  }
  .inside {
    padding: 0 0 10px;
  }
  .state {
    width: auto;
  }
  .entry-open {
    min-height: 57px;
    gap: 9px;
  }
}
</style>
