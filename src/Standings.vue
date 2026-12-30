<script setup>
import { ref, computed, onMounted } from 'vue'
import { Search, RefreshCw, Crosshair, Trophy, LoaderCircle } from 'lucide-vue-next'
import { match } from './library'
const props = defineProps(['cid', 'api', 'user'])
const data = ref({ columns: [], rows: [] }),
  busy = ref(false),
  error = ref(''),
  query = ref(''),
  selfOnly = ref(false),
  table = ref()
const me = computed(() => data.value.rows.find((r) => r.self))
const filtered = computed(() =>
  data.value.rows.filter((r) => (selfOnly.value ? r.self : match(r.label + ' ' + r.nickname, query.value)))
)
function toggleSelf() {
  selfOnly.value = !selfOnly.value
  query.value = ''
  table.value?.scrollTo(0, 0)
}
async function refresh() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    data.value = await props.api('rankings', { cid: props.cid })
    if (!me.value) selfOnly.value = false
  } catch (e) {
    error.value = e.message
    data.value = { columns: [], rows: [] }
    selfOnly.value = false
  } finally {
    busy.value = false
  }
}
onMounted(refresh)
</script>
<template>
  <div class="tools rank-tools">
    <div class="find">
      <Search /><input
        type="search"
        v-model="query"
        :disabled="selfOnly"
        aria-label="搜索选手"
        placeholder="搜索账号或昵称"
      />
    </div>
    <button v-if="me" class="quiet" :class="{ on: selfOnly }" @click="toggleSelf">
      <Crosshair />{{ selfOnly ? '查看全部' : '我的名次 · ' + me.rank }}
    </button>
    <button class="icon" title="刷新排行榜" @click="refresh" :disabled="busy">
      <RefreshCw :class="{ spin: busy }" />
    </button>
  </div>
  <div v-if="error || !filtered.length" class="absent" role="status">
    <LoaderCircle v-if="busy" class="spin" /><Trophy v-else />
    {{ busy ? '正在获取比赛排名…' : error || (query ? '没有匹配的选手' : '学校暂无排名记录') }}
    <button v-if="error && !busy" class="quiet" @click="refresh">重试</button>
  </div>
  <div class="rank-scroll" v-else ref="table">
    <table class="ranking" aria-label="比赛排行榜">
      <thead>
        <tr>
          <th>名次</th>
          <th>选手</th>
          <th v-for="(c, i) in data.columns" :key="i">{{ c }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(r, i) in filtered" :key="i" :class="{ self: r.self }">
          <td>
            <b :data-rank="r.rank">{{ r.rank }}</b>
          </td>
          <td>
            <strong>{{ r.label }}</strong><em v-if="r.self">我</em
            ><small v-if="r.nickname">{{ r.nickname }}</small>
          </td>
          <td v-for="(v, j) in r.values" :key="j">{{ v || '–' }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
