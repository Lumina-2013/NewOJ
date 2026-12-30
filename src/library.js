import { demo, examples } from './examples'
export const sampleRows = examples.map(({ cid, pid, title }, i) => ({
  cid,
  pid,
  title,
  task: demo,
  topic: ['前缀和', '基础运算', '数组遍历', '栈', '双指针', '滑动窗口'][i],
  index: i,
}))
export const idOf = (row) => row.cid + '/' + row.pid
export const live = (item) => /运行中|进行中|已开始/.test(item.state)
export const match = (value, query) => String(value).toLowerCase().includes(query.trim().toLowerCase())
export const orderTasks = (rows, pins) => [
  ...rows.filter((r) => pins.includes(r.cid)),
  ...rows.filter((r) => !pins.includes(r.cid)),
]
