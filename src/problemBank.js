// The public library is a separate workspace. Never infer a contest slot
// from a public ID, even when the two statements happen to be identical.
export const bankTask = Object.freeze({ cid: 'bank', title: 'LBOJ 题库' })
export function parseId(value) {
  return (
    String(value ?? '')
      .trim()
      .match(/^(?:[Pp#]\s*)?([1-9]\d{0,11})$/)?.[1] || ''
  )
}
export function byId(value) {
  const id = parseId(value)
  if (!id) throw Error('请输入有效的题号。')
  return { cid: 'bank', pid: 'id' + id, id, title: '题目 ' + id, tags: [], rate: null }
}
export const rates = [
  { label: '全部通过率', value: '' },
  { label: '低于 30%', value: 'low' },
  { label: '30% 至 60%', value: 'mid' },
  { label: '60% 及以上', value: 'high' },
  { label: '暂无通过率', value: 'unknown' },
]
export const perPage = 50
// Lists may have been cached before the last submission. A confirmed AC in
// either source wins, and a direct-ID lookup carries no verdict of its own.
export function bankStatus(source, recent) {
  if (source === 'ac' || recent === 'ac') return 'ac'
  if (recent === 'pending' || recent === 'failed') return recent
  if (source === 'failed' || source === 'none') return source
  return recent || source || 'unknown'
}
export function filterBank(
  items,
  { search = '', tag = '', rate = '', state = '', sort = 'id', statusOf = (item) => item.status } = {}
) {
  const query = search.trim().toLowerCase(),
    id = parseId(query)
  const rows = items.filter((item) => {
    if (id ? item.id !== id : !item.title.toLowerCase().includes(query)) return false
    if (tag && !item.tags.some((t) => t.toLowerCase().includes(tag.trim().toLowerCase()))) return false
    if (state && statusOf(item) !== state) return false
    if (!rate) return true
    if (rate === 'unknown') return item.rate == null
    if (item.rate == null) return false
    return rate === 'low'
      ? item.rate < 30
      : rate === 'mid'
        ? item.rate >= 30 && item.rate < 60
        : item.rate >= 60
  })
  const byNumber = (a, b) => Number(a.id) - Number(b.id)
  if (sort === 'rateAsc' || sort === 'rateDesc') {
    const direction = sort === 'rateAsc' ? 1 : -1
    return rows.sort((a, b) => {
      if ((a.rate == null) !== (b.rate == null)) return a.rate == null ? 1 : -1
      return (a.rate - b.rate) * direction || byNumber(a, b)
    })
  }
  return rows.sort((a, b) => (sort === 'newest' ? byNumber(b, a) : byNumber(a, b)))
}

// In-memory, account-scoped window of source pages. A repeat request while the
// network is slow reuses the same promise. Limit the number of cached searches.
export function createBankCache(fetchPage) {
  const searches = new Map()
  function get(search, page, force = false) {
    let bucket = searches.get(search)
    if (!bucket) {
      if (searches.size >= 6) searches.delete(searches.keys().next().value)
      bucket = new Map()
      searches.set(search, bucket)
    }
    if (!force && bucket.has(page)) return bucket.get(page)
    const request = Promise.resolve()
      .then(() => fetchPage({ search, page }))
      .then((data) => {
        if (
          !Array.isArray(data?.items) ||
          !Number.isInteger(data.pages) ||
          data.pages < 1 ||
          data.pages > 9999
        )
          throw Error('未能读取题库，请更新本机连接服务。')
        return data
      })
      .catch((e) => {
        if (bucket.get(page) === request) bucket.delete(page)
        throw e
      })
    bucket.set(page, request)
    return request
  }
  return { get, clear: () => searches.clear() }
}
