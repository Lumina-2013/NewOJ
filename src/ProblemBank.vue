<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import {
  ArrowRight,
  ArrowUpDown,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleDashed,
  Dices,
  Layers3,
  LoaderCircle,
  Pause,
  RefreshCw,
  Search,
  Tags,
  X,
} from 'lucide-vue-next'
import { bankTask, bankStatus, createBankCache, filterBank, parseId, perPage, rates } from './problemBank'
import { idOf, sampleRows } from './library'
import { statusNames } from './progress'
import { letter } from './session'
import './bank.css'

const props = defineProps(['api', 'active', 'user', 'progress', 'favorites', 'loading'])
const emit = defineEmits(['login', 'favorite', 'solve', 'demo'])
const field = ref(),
  scroller = ref()
const query = ref(''),
  tag = ref(''),
  rate = ref(''),
  state = ref(''),
  sort = ref('id')
const current = ref(1),
  pages = ref(1),
  jump = ref(1),
  resultPage = ref(1)
const pageItems = shallowRef([]),
  collected = shallowRef([])
const pending = ref(false),
  error = ref(''),
  scanning = ref(false),
  across = ref(false),
  scanned = ref(0)
const id = computed(() => parseId(query.value))
const sourceSearch = computed(() => tag.value.trim() || (id.value ? '' : query.value.trim()))
const cache = createBankCache((params) => props.api('bank', params))
const types = ref([])
const knownTags = computed(() => [
  ...new Set([...types.value, ...(!props.user ? sampleRows.map((r) => r.topic) : [])]),
])
const sample = sampleRows.map((row) => ({ ...row, id: letter(row.index), tags: [row.topic], rate: null }))
const starred = computed(() => new Set(props.favorites.map(idOf)))
const statusOf = (item) => bankStatus(item.status, props.progress[idOf(item)])
const rows = computed(() =>
  filterBank(!props.user ? sample : across.value ? collected.value : pageItems.value, {
    search: query.value,
    tag: tag.value,
    rate: rate.value,
    state: state.value,
    sort: sort.value,
    statusOf,
  })
)
const lastPage = computed(() =>
  across.value ? Math.max(1, Math.ceil(rows.value.length / perPage)) : pages.value
)
const page = computed(() => (across.value ? Math.min(resultPage.value, lastPage.value) : current.value))
const visible = computed(() =>
  across.value ? rows.value.slice((page.value - 1) * perPage, page.value * perPage) : rows.value
)
const hasFilters = computed(
  () => !!(rate.value || state.value || query.value || tag.value || sort.value !== 'id')
)
const complete = computed(() => across.value && scanned.value >= pages.value)
const canOpen = computed(() => !!id.value || rows.value.length > 0)
const progressPct = computed(() => Math.round((100 * scanned.value) / pages.value))
let revision = 0,
  timer,
  loadedKey = null

function discover(items) {
  const added = items.flatMap((item) => item.tags)
  if (added.length) types.value = [...new Set([...types.value, ...added])].slice(0, 500)
}
function stop() {
  ++revision
  clearTimeout(timer)
  pending.value = scanning.value = false
}
function exitScan() {
  stop()
  resetScan()
}
function resetScan() {
  across.value = false
  collected.value = []
  scanned.value = 0
  resultPage.value = 1
}
function message(e) {
  return /请求参数不正确|不支持的操作/.test(e.message)
    ? '当前连接服务未支持题库，请更新到 NewOJ 1.4.0 或更高版本。'
    : e.message
}
async function loadPage(number = 1, force = false) {
  stop()
  if (!props.active || !props.user) return
  resetScan()
  const request = revision,
    key = sourceSearch.value
  pending.value = true
  error.value = ''
  if (force) cache.clear()
  try {
    const data = await cache.get(key, number, force)
    if (request !== revision) return
    if (number > data.pages) return loadPage(data.pages)
    loadedKey = key
    pageItems.value = data.items
    pages.value = data.pages
    current.value = number
    discover(data.items)
  } catch (e) {
    if (request === revision) error.value = message(e)
  } finally {
    if (request === revision) {
      pending.value = false
      jump.value = page.value
    }
  }
}
// Cross-page filters are opt-in. Fetch metadata only, one page at a time.
// Returning to the IDE, switching accounts or hiding the tab stops the scan.
async function scan() {
  if (!props.user || !props.active || scanning.value || pending.value) return
  stop()
  const request = revision,
    key = sourceSearch.value
  across.value = scanning.value = true
  error.value = ''
  const seen = new Set(collected.value.map((row) => row.id))
  try {
    while (request === revision && scanned.value < pages.value) {
      const number = scanned.value + 1
      const data = await cache.get(key, number)
      if (request !== revision) return
      pages.value = data.pages
      const added = data.items.filter((row) => !seen.has(row.id))
      if (data.items.length && !added.length) throw Error('原站返回了重复页，已暂停。请刷新题库。')
      added.forEach((row) => seen.add(row.id))
      collected.value = [...collected.value, ...added]
      discover(added)
      scanned.value = number
      if (number < pages.value) await new Promise((resolve) => setTimeout(resolve, 600))
    }
  } catch (e) {
    if (request === revision) error.value = message(e)
  } finally {
    if (request === revision) scanning.value = false
  }
}
function clear() {
  query.value = tag.value = rate.value = state.value = ''
  sort.value = 'id'
}
function gotoPage(n) {
  const value = Math.min(lastPage.value, Math.max(1, Math.floor(Number(n) || 1)))
  jump.value = value
  if (value === page.value) return
  if (across.value) resultPage.value = value
  else loadPage(value)
  scroller.value?.scrollTo(0, 0)
}
function solve(item) {
  if (props.loading) return
  if (item?.cid === 'demo') return emit('demo', item)
  if (!item && !id.value) return
  emit('solve', item || id.value, visible.value)
}
function random() {
  const pool = rows.value.filter((row) => statusOf(row) !== 'ac')
  const list = pool.length ? pool : rows.value
  if (list.length) solve(list[Math.floor(Math.random() * list.length)])
}
function find() {
  if (id.value) return solve(rows.value.find((row) => row.id === id.value))
  if (!props.user && !rows.value.length) return emit('login')
  if (sourceSearch.value !== loadedKey && props.user) return loadPage()
  if (rows.value.length === 1) solve(rows.value[0])
}
function search() {
  field.value?.focus()
  field.value?.select()
}
function pauseHidden() {
  if (document.hidden && scanning.value) stop()
}
document.addEventListener('visibilitychange', pauseHidden)
onBeforeUnmount(() => {
  stop()
  document.removeEventListener('visibilitychange', pauseHidden)
})
defineExpose({ search })
watch(page, (p) => {
  jump.value = p
})
watch([rate, state, tag, sort, query], () => {
  resultPage.value = 1
})
watch(sourceSearch, () => {
  stop()
  resetScan()
  error.value = ''
  if (!props.user || !props.active) return
  pending.value = true
  timer = setTimeout(() => loadPage(), sourceSearch.value ? 430 : 0)
})
watch(
  () => props.user,
  () => {
    stop()
    cache.clear()
    clear()
    resetScan()
    loadedKey = null
    types.value = pageItems.value = []
    current.value = pages.value = jump.value = 1
    error.value = ''
    scroller.value?.scrollTo(0, 0)
  }
)
watch(
  [() => props.active, () => props.user],
  ([active, user]) => {
    if (!active || !user) return stop()
    if (loadedKey !== sourceSearch.value) loadPage()
  },
  { immediate: true }
)
</script>
<template>
  <div class="home-scroll bank-page" ref="scroller" role="main" aria-label="题库">
    <div class="hub" :class="{ 'in-view': active }">
      <div class="bank-heading">
        <div>
          <h1>题库</h1>
          <p v-if="user">
            LBOJ <span>·</span> {{ across ? '跨页筛选' : '第 ' + current + ' / ' + pages + ' 页' }}
          </p>
          <p v-else>内置练习 <span>·</span> 登录后查看 LBOJ 原站题库</p>
        </div>
        <div class="spacer"></div>
        <button class="quiet" :disabled="loading || !rows.length || pending" @click="random">
          <Dices />随机一题
        </button>
        <button v-if="!user" class="primary" @click="emit('login')">登录 LBOJ<ArrowRight /></button>
        <button v-else class="icon" title="刷新题库" :disabled="pending" @click="loadPage(current, true)">
          <RefreshCw :class="{ spin: pending }" />
        </button>
      </div>
      <section class="paper bank-sheet">
        <div class="bank-filters">
          <form class="find bank-query" @submit.prevent="find">
            <Search /><input
              type="search"
              ref="field"
              v-model="query"
              maxlength="80"
              placeholder="输入题号直达，或搜索题名"
              aria-label="题号或题名"
            />
            <button type="submit" v-if="id" class="bank-jump" :disabled="loading">
              打开 {{ id }}<ArrowRight />
            </button>
            <kbd v-else-if="!query">Ctrl K</kbd>
          </form>
          <div class="find type-query">
            <Tags /><input
              v-model="tag"
              type="search"
              list="bank-types"
              placeholder="题目类型"
              maxlength="80"
              aria-label="题目类型"
            />
            <datalist id="bank-types">
              <option v-for="name in knownTags" :key="name" :value="name" />
            </datalist>
          </div>
          <select v-model="rate" aria-label="通过率" :disabled="!user">
            <option v-for="r in rates" :key="r.value" :value="r.value">{{ r.label }}</option>
          </select>
          <select v-model="state" aria-label="作答状态" :disabled="!user">
            <option value="">全部状态</option>
            <option v-for="s in ['none', 'failed', 'ac']" :key="s" :value="s">{{ statusNames[s] }}</option>
          </select>
          <button class="icon" v-if="hasFilters" title="清空筛选" aria-label="清空筛选" @click="clear">
            <X />
          </button>
        </div>
        <div class="bank-summary">
          <span aria-live="polite">
            <template v-if="pending">正在读取题库…</template>
            <template v-else-if="!user">示例 · {{ rows.length }} 题</template>
            <template v-else
              >{{ complete || pages === 1 ? '共' : across ? '已找到' : '本页' }}
              {{ rows.length }} 题</template
            >
          </span>
          <template v-if="user && (pages > 1 || across) && !id">
            <button
              v-if="!across"
              class="quiet"
              :disabled="pending || !!error"
              @click="scan"
              title="逐页读取当前搜索结果中的题目列表"
            >
              <Layers3 />跨页筛选
            </button>
            <template v-else>
              <span class="scan-meter" :title="progressPct + '%'"
                ><i :style="{ width: progressPct + '%' }"></i
              ></span>
              <span>{{ scanned }} / {{ pages }} 页</span>
              <button class="quiet" v-if="scanning" @click="stop"><Pause />暂停</button>
              <button class="quiet" v-else-if="!complete" @click="scan">继续</button>
              <button class="quiet" @click="exitScan">按页浏览</button>
            </template>
          </template>
          <div class="spacer"></div>
          <label class="bank-order" v-if="user"
            ><ArrowUpDown /><select aria-label="题库排序" v-model="sort">
              <option value="id">题号升序</option>
              <option value="newest">题号降序</option>
              <option value="rateDesc">通过率从高到低</option>
              <option value="rateAsc">通过率从低到高</option>
            </select></label
          >
        </div>
        <div class="inline-error" v-if="error">
          {{ error }}<button class="quiet" @click="across ? scan() : loadPage()">重试</button>
        </div>
        <div class="bank-table" :aria-busy="pending">
          <div class="bank-grid bank-columns">
            <span>题号</span><span>标题</span><span>类型</span><span>通过率</span><span>状态</span>
          </div>
          <div class="bank-grid bank-line" v-for="item in visible" :key="idOf(item)">
            <button class="bank-title" :disabled="loading" @click="solve(item)">
              <b>{{ item.id }}</b>
              <strong class="truncate" :title="item.title">{{ item.title }}</strong>
            </button>
            <span class="bank-tags" :title="item.tags.join(' · ')">
              <button
                v-for="name in item.tags.slice(0, 2)"
                :key="name"
                @click="tag = tag === name ? '' : name"
                :class="{ active: tag === name }"
              >
                {{ name }}
              </button>
              <span v-if="!item.tags.length">—</span>
            </span>
            <span
              class="bank-rate"
              :title="item.submitted != null ? '通过 ' + item.accepted + ' / 提交 ' + item.submitted : ''"
            >
              <i v-if="item.rate != null"><i :style="{ width: item.rate + '%' }"></i></i>
              {{ item.rate == null ? '—' : Number(item.rate.toFixed(1)) + '%' }}
            </span>
            <span
              v-if="user"
              class="bank-status"
              :class="statusOf(item)"
              :title="statusNames[statusOf(item)]"
            >
              <CheckCircle2 v-if="statusOf(item) === 'ac'" /><CircleAlert
                v-else-if="statusOf(item) === 'failed'"
              /><CircleDashed v-else />
              <span>{{ statusNames[statusOf(item)] }}</span>
            </span>
            <span v-else class="bank-status">示例</span>
            <button
              class="icon fav"
              :class="{ kept: starred.has(idOf(item)) }"
              :title="starred.has(idOf(item)) ? '取消收藏' : '收藏题目'"
              @click="
                emit('favorite', {
                  cid: item.cid,
                  pid: item.pid,
                  title: item.title,
                  task: item.task || bankTask,
                })
              "
            >
              <Bookmark />
            </button>
          </div>
        </div>
        <div class="absent" v-if="!visible.length && !error">
          <template v-if="pending || scanning"><LoaderCircle class="spin" />正在查找题目…</template>
          <template v-else-if="id"
            ><Search />{{ user ? '当前列表没有该题号' : '登录后可查找学校题号'
            }}<button class="quiet" :disabled="loading || !canOpen" @click="find">
              直接打开 {{ id }}<ArrowRight /></button
          ></template>
          <template v-else
            ><Search />{{ user && !complete && pages > 1 ? '当前范围内没有匹配的题目' : '没有匹配的题目'
            }}<button v-if="hasFilters" class="quiet" @click="clear">清空筛选</button
            ><button v-if="!user" class="quiet" @click="emit('login')">登录 LBOJ</button></template
          >
        </div>
        <form v-if="user && lastPage > 1" class="bank-pages" @submit.prevent="gotoPage(jump)">
          <button
            type="button"
            class="icon"
            title="上一页"
            :disabled="page <= 1 || pending"
            @click="gotoPage(page - 1)"
          >
            <ChevronLeft />
          </button>
          <input
            type="number"
            min="1"
            :max="lastPage"
            v-model="jump"
            aria-label="跳转页码"
            @change="gotoPage(jump)"
          />
          <span>/ {{ lastPage }}</span>
          <button
            type="button"
            class="icon"
            title="下一页"
            :disabled="page >= lastPage || pending"
            @click="gotoPage(page + 1)"
          >
            <ChevronRight />
          </button>
        </form>
      </section>
    </div>
  </div>
</template>
