export const statusNames = {
  ac: '已通过',
  failed: '未通过',
  pending: '评测中',
  none: '未提交',
  unknown: '暂无记录',
  offline: '未同步',
  loading: '同步中',
}

// Records are newest first. A later failed attempt does not undo a previous AC.
export function summarize(rows, complete = false) {
  if (rows.some((r) => /^(答案正确|正确|accepted|ac)$/i.test(r.label.trim()))) return 'ac'
  if (!rows.length) return complete ? 'none' : 'unknown'
  if (/等待|评测中|编译中|pending|judging|compiling/i.test(rows[0].label)) return 'pending'
  if (rows.some((r) => /错误|超限|wrong answer|error|exceeded|^(wa|tle|mle|re|ce|pe|ole)$/i.test(r.label)))
    return 'failed'
  return 'unknown'
}
