import { ref, computed } from 'vue'
import { demo, examples } from './examples'
import { bankTask, bankStatus, byId, parseId } from './problemBank'
import { summarize } from './progress'
const prefix = 'newoj-'
const desktop = typeof window !== 'undefined' && window.newojDesktop
const remote = import.meta.env.VITE_BRIDGE_ORIGIN
export const needsBridge = !desktop && location.hostname === 'lumina-2013.github.io' && !remote
export const bridge = remote
  ? new URL(remote).origin
  : desktop
    ? 'desktop'
    : location.hostname === '127.0.0.1' && /^43(?:1[7-9]|20)$/.test(location.port)
      ? location.origin
      : 'http://127.0.0.1:' + (needsBridge ? 4318 : 4317)
if (remote && !bridge.startsWith('https://')) throw Error('请使用 HTTPS 连接服务')
const scratch = Object.freeze({ cid: 'local', pid: '0', title: '本地调试', sections: [], examples: [] })
export function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(prefix + key)) ?? fallback
  } catch {
    return fallback
  }
}
export function write(key, value) {
  try {
    localStorage.setItem(prefix + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
export const letter = (i) => (i < 26 ? String.fromCharCode(65 + i) : String(i + 1))
export function useSchool(notify) {
  const home = ref(true)
  const homeTab = ref('home')
  const recent = ref([])
  const favorites = ref([])
  const stored = (key) => key + '-' + (user.value || 'guest')
  function loadPersonal() {
    recent.value = read(stored('recent'), [])
    favorites.value = read(stored('favorites'), [])
  }
  function favorite(record) {
    const idx = favorites.value.findIndex((x) => x.cid === record.cid && x.pid === record.pid)
    if (idx === -1) favorites.value.unshift(record)
    else favorites.value.splice(idx, 1)
    if (!write(stored('favorites'), favorites.value)) notify('收藏保存失败')
  }
  function remember(task, problem) {
    const { cid, pid, title } = problem
    const last = { cid, pid, title, task }
    recent.value = [last, ...recent.value.filter((x) => x.cid !== cid || x.pid !== pid)].slice(0, 6)
    write(stored('recent'), recent.value)
  }
  const token = ref(sessionStorage.getItem('newoj-token') || '')
  const user = ref(sessionStorage.getItem('newoj-user') || '')
  // Only a presentation flag is remembered. Never persist the developer password,
  // pass it to IPC or use this flag to authorize an operation.
  const maxKey = () => 'max-' + user.value.trim().toLowerCase()
  const maxMode = ref(!!token.value && !!user.value && read(maxKey(), false) === true)
  function forgetMax() {
    if (!user.value) return
    maxMode.value = false
    if (!write(maxKey(), false)) notify('本机设置保存失败')
  }
  function enterAccount(result, enableMax = false) {
    token.value = result.token
    user.value = result.user
    maxMode.value = enableMax || read(maxKey(), false) === true
    if (enableMax && !write(maxKey(), true)) notify('Max 已开启，但未能保存到本机')
    sessionStorage.setItem('newoj-token', result.token)
    sessionStorage.setItem('newoj-user', result.user)
    loadPersonal()
  }
  const modal = ref(''),
    error = ref(''),
    loading = ref(false),
    authBusy = ref(false)
  const list = ref([]),
    selected = ref(demo),
    questions = ref(examples),
    idx = ref(0),
    stats = ref({})
  const assignment = ref(demo),
    problem = ref(examples[0]),
    problems = ref(examples)
  const page = ref(1),
    pages = ref(1),
    search = ref(''),
    syncing = ref(false),
    syncError = ref('')
  const visible = computed(() =>
    list.value.filter((x) => (x.cid + x.title).toLowerCase().includes(search.value.toLowerCase()))
  )
  const cache = new Map()
  const questionError = ref('')
  const pending = new Map()
  let preloadId = 0
  function loadProblem(item) {
    const key = item.cid + '/' + item.pid
    if (item.cid === 'demo' || item.cid === 'local') return Promise.resolve(item)
    if (cache.has(key)) return Promise.resolve(cache.get(key))
    if (pending.has(key)) return pending.get(key)
    const owner = token.value
    const request = api('problem', { cid: item.cid, pid: item.pid })
      .then(async (data) => {
        // Web clients can be newer than a running local bridge.
        if (!data.examples?.length && !data.sections.some((s) => s.examples?.length)) {
          const { embeddedSamples } = await import('./markdown')
          data.examples = embeddedSamples(data.sections)
        }
        if (owner !== token.value) throw Error('账号已切换。')
        if (cache.size >= 64) cache.delete(cache.keys().next().value)
        cache.set(key, data)
        return data
      })
      .finally(() => {
        if (pending.get(key) === request) pending.delete(key)
      })
    pending.set(key, request)
    return request
  }
  // Fetch a single open set in order. Foreground navigation reuses in-flight work.
  async function preload(items) {
    const id = ++preloadId
    for (const item of items) {
      if (cache.has(item.cid + '/' + item.pid)) continue
      await new Promise((resolve) => setTimeout(resolve, 1100))
      if (id !== preloadId || !token.value) return
      try {
        await loadProblem(item)
      } catch {
        break
      }
    }
  }
  const target = computed(() => ({ cid: problem.value.cid, pid: problem.value.pid }))
  const progress = ref({})
  let progressId = 0
  function mark(item, status) {
    const key = item.cid + '/' + item.pid
    if (progress.value[key] === 'ac') return
    if (
      ['offline', 'unknown'].includes(status) &&
      ['pending', 'failed', 'none'].includes(progress.value[key])
    )
      return
    progress.value[key] = status
  }
  async function refreshProgress(rows) {
    if (!rows.length || ['demo', 'bank'].includes(rows[0].cid) || !token.value) return
    const id = ++progressId
    const cid = rows[0].cid
    try {
      const data = await api('progress', { cid })
      if (id === progressId) for (const row of rows) mark(row, data[row.pid] || 'unknown')
    } catch (e) {
      if (id !== progressId) return
      if (!e.message.includes('请求参数不正确')) {
        for (const row of rows) mark(row, 'offline')
        return
      }
      // A running bridge from an earlier release only supports per-problem history.
      for (const row of rows) {
        if (
          id !== progressId ||
          (modal.value !== 'questions' && !(home.value && homeTab.value === 'assignments'))
        )
          break
        if (progress.value[cid + '/' + row.pid] === 'ac') continue
        try {
          const history = await api('history', { cid, pid: row.pid })
          if (id === progressId) mark(row, summarize(history))
        } catch {
          if (id === progressId) mark(row, 'offline')
        }
      }
    }
  }
  let revision = 0,
    syncId = 0
  let afterLogin = null
  function reset() {
    afterLogin = null
    questionError.value = ''
    ++progressId
    progress.value = {}
    ++syncId
    ++revision
    ++preloadId
    pending.clear()
    sessionStorage.removeItem('newoj-last')
    sessionStorage.removeItem('newoj-token')
    sessionStorage.removeItem('newoj-user')
    token.value = user.value = syncError.value = ''
    maxMode.value = false
    loadPersonal()
    goHome()
    list.value = []
    stats.value = {}
    cache.clear()
    syncing.value = loading.value = false
    selected.value = assignment.value = demo
    questions.value = problems.value = examples
    idx.value = 0
    problem.value = examples[0]
  }
  async function api(action, params = {}) {
    let r
    const id = token.value
    if (desktop) {
      let res
      try {
        // Reactive Vue objects cannot cross the context bridge as-is; send plain JSON text.
        res = await desktop.api(action, JSON.stringify(params ?? {}), id)
      } catch {
        throw Error('桌面服务暂时不可用，请重启 NewOJ。')
      }
      if (id !== token.value) throw Error('账号已切换。')
      const data = res?.data || {}
      if (res?.status === 401) {
        reset()
        modal.value = 'login'
        error.value = data.error || '请重新登录 LBOJ。'
      }
      if (!res?.ok) throw Error(data.error || '连接失败，请重试。')
      return data
    }
    try {
      r = await fetch(bridge + '/api/' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + id },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(55000),
      })
    } catch {
      throw Error(
        action === 'submit'
          ? '提交状态未知，请检查提交记录后再试。'
          : remote
            ? '无法连接学校服务，请检查服务地址及站点授权。'
            : '无法连接本机服务，请启动 NewOJ 并检查站点授权。'
      )
    }
    const data = await r.json()
    if (id !== token.value) throw Error('账号已切换。')
    if (r.status === 401) {
      reset()
      modal.value = 'login'
      error.value = data.error
    }
    if (!r.ok) throw Error(data.error || '连接失败，请重试。')
    return data
  }
  async function logout() {
    api('logout').catch(() => {})
    modal.value = ''
    reset()
  }
  async function sync(first) {
    const id = ++syncId
    syncing.value = true
    syncError.value = ''
    try {
      let result = first || (await api('contests', { page: 1 }))
      if (id !== syncId) return
      list.value = result.items
      page.value = 1
      pages.value = result.pages
      const seen = new Set(list.value.map((x) => x.cid))
      while (page.value < pages.value) {
        const more = await api('contests', { page: page.value + 1 })
        if (id !== syncId) return
        page.value++
        pages.value = Math.max(pages.value, more.pages)
        const added = more.items.filter((a) => !seen.has(a.cid))
        if (!added.length) break
        added.forEach((a) => seen.add(a.cid))
        list.value.push(...added)
      }
    } catch (e) {
      if (id === syncId) syncError.value = e.message
    } finally {
      if (id === syncId) syncing.value = false
    }
  }
  function open(name) {
    if (name === 'local') return openLocal()
    if (['assignments', 'bank', 'stars'].includes(name)) return goHome(name)
    if (name !== 'login') afterLogin = null
    const keepTasks =
      home.value &&
      homeTab.value === 'assignments' &&
      loading.value &&
      !questions.value.length &&
      (name === 'settings' || name === 'profile' || (!name && !!modal.value))
    if (!keepTasks) {
      ++revision
      loading.value = false
    }
    modal.value = name
    error.value = search.value = ''
    if (name === 'profile') {
      const owner = token.value
      api('profile')
        .then((r) => {
          if (owner === token.value) stats.value = r
        })
        .catch((e) => {
          if (modal.value === 'profile' && owner === token.value) error.value = e.message
        })
    }
    if (name === 'questions') {
      selected.value = assignment.value
      questions.value = problems.value
      if (questions.value.length) refreshProgress(questions.value)
    }
  }
  async function login({ user: account, password }, enableMax = false) {
    if (authBusy.value) return
    error.value = ''
    authBusy.value = true
    try {
      // The login API receives exactly the two school fields, even if the UI adds more options.
      const result = await api('login', { user: account.trim(), password })
      if (!result?.token || !result.user) throw Error('未收到学校登录状态，请重试。')
      enterAccount(result, enableMax === true)
      const redirect = afterLogin
      goHome(homeTab.value)
      sync(result.refresh ? undefined : result)
      if (redirect) await openBank(redirect)
    } catch (e) {
      error.value = e.message
    } finally {
      authBusy.value = false
    }
  }
  async function choose(item, silent = false, inline = false) {
    open('')
    questionError.value = ''
    if (!silent) modal.value = 'questions'
    ++progressId
    ++preloadId
    const id = revision
    selected.value = item
    questions.value = []
    loading.value = true
    try {
      const data = item.cid === 'demo' ? examples : await api('questions', { cid: item.cid })
      if (id === revision) {
        questions.value = data
        refreshProgress(data)
        if (item.cid !== 'demo') preload(data)
      }
    } catch (e) {
      if (id === revision) {
        questionError.value = e.message
        if (silent) {
          if (!inline) notify(e.message)
        } else error.value = e.message
      }
    } finally {
      if (id === revision) loading.value = false
    }
    return id === revision
  }
  async function openLocal() {
    if (loading.value) return
    open('')
    ++progressId
    ++preloadId
    selected.value = { cid: 'local', title: scratch.title }
    questions.value = [scratch]
    await change(0, true)
  }
  async function openBank(input, group = []) {
    if (loading.value) return
    const id = parseId(typeof input === 'object' ? input?.pid?.slice(2) : input)
    if (!id) return notify('请输入有效的题号。')
    if (!token.value) {
      open('login')
      afterLogin = id
      return
    }
    // Keep only the visible slice for fast navigation. No preload or contest
    // progress requests should be made when entering the public library.
    const rows = group.filter((row) => row.cid === 'bank' && /^id[1-9]\d{0,11}$/.test(row.pid))
    const index = rows.findIndex((row) => row.pid === 'id' + id)
    open('')
    ++progressId
    ++preloadId
    selected.value = bankTask
    questions.value = index === -1 ? [byId(id)] : rows
    for (const row of questions.value) mark(row, bankStatus(row.status, progress.value['bank/' + row.pid]))
    await change(Math.max(index, 0), true)
  }
  async function change(i, inModal = false) {
    if (loading.value) return
    const group = inModal ? questions.value : problems.value
    const task = inModal ? selected.value : assignment.value
    const item = group[i]
    if (!item) return
    const id = ++revision
    error.value = ''
    loading.value = true
    try {
      const data = await loadProblem(item)
      if (id !== revision) return
      assignment.value = task
      problems.value = group
      idx.value = i
      problem.value = { ...item, ...data, title: data.title || item.title }
      if (task.cid === 'bank') {
        group[i] = { ...item, title: problem.value.title }
      }
      document.title = problem.value.title + ' · NewOJ'
      modal.value = ''
      if (item.cid !== 'local') remember(task, problem.value)
      const route = '#/work/' + task.cid + '/' + item.pid
      if (location.hash !== route) window.history[home.value ? 'pushState' : 'replaceState'](null, '', route)
      home.value = false
      if (!['demo', 'local'].includes(item.cid))
        sessionStorage.setItem('newoj-last', JSON.stringify([task, i, item.pid, user.value]))
      else sessionStorage.removeItem('newoj-last')
    } catch (e) {
      if (id === revision) {
        if (modal.value) error.value = e.message
        else notify(e.message)
      }
    } finally {
      if (id === revision) loading.value = false
    }
  }
  function goHome(tab = 'home', push = true) {
    open('')
    const hash = tab === 'home' ? '#/' : '#/' + tab
    if (push && (location.hash || '#/') !== hash) window.history.pushState(null, '', hash)
    ++preloadId
    homeTab.value = tab
    home.value = true
    document.title = { home: '首页', assignments: '比赛作业', bank: '题库', stars: '收藏' }[tab] + ' · NewOJ'
  }
  async function resume(record) {
    if (loading.value) return
    if (!record) return choose(demo)
    if (record.cid === 'bank') return openBank(record)
    if (record.cid !== 'demo' && !user.value) return open('login')
    if (assignment.value.cid === record.cid && problems.value.some((p) => p.pid === record.pid)) {
      return change(problems.value.findIndex((p) => p.pid === record.pid))
    }
    if (!(await choose(record.task, true))) return
    const i = questions.value.findIndex((q) => q.pid === record.pid)
    if (i >= 0) await change(i, true)
    else if (questions.value.length) notify('该题已不在作业中')
  }
  function route() {
    if (location.hash === '#/work/local/0') return openLocal()
    const publicId = location.hash.match(/^#\/work\/bank\/id([1-9]\d{0,11})$/)?.[1]
    if (publicId) {
      if (!token.value) goHome('bank', false)
      return openBank(publicId)
    }
    const match = location.hash.match(/^#\/work\/(demo|\d+)\/((?:id)?\d+)$/)
    if (!match) return goHome(location.hash.match(/^#\/(assignments|stars|bank)$/)?.[1] || 'home', false)
    const [, cid, pid] = match
    if (cid !== 'demo' && !token.value) {
      goHome()
      return open('login')
    }
    const task =
      cid === 'demo'
        ? demo
        : recent.value.find((x) => x.cid === cid)?.task ||
          list.value.find((a) => a.cid === cid) || { cid, title: '比赛作业 #' + cid }
    resume({ task, cid, pid })
  }
  async function resumeSaved() {
    if (!desktop?.loginWithSaved || desktop.autoLogin === false) return null
    try {
      const res = await desktop.loginWithSaved()
      if (!res?.ok || !res.data?.token || !res.data?.user) return null
      if (token.value || authBusy.value || modal.value === 'login') return null
      enterAccount(res.data)
      return res.data
    } catch {
      return null
    }
  }
  async function restore() {
    loadPersonal()
    let initial = null
    if (!token.value && desktop?.loginWithSaved) initial = await resumeSaved()
    if (token.value) sync(initial ? (initial.refresh ? undefined : initial) : undefined)
    route()
  }
  return {
    home,
    homeTab,
    goHome,
    openBank,
    resume,
    route,
    recent,
    favorites,
    favorite,
    progress,
    mark,
    api,
    user,
    maxMode,
    forgetMax,
    modal,
    error,
    loading,
    authBusy,
    list,
    selected,
    questionError,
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
    logout,
    sync,
    open,
    login,
    choose,
    change,
    restore,
  }
}
