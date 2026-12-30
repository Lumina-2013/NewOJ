export const portraits = [
  ['tangerine', '海风橘猫'],
  ['orbit', '月光耳机猫'],
  ['matcha', '新芽熊猫'],
  ['momo', '桃桃兔'],
  ['byte', '代码机器人'],
  ['cocoa', '柚子水豚'],
  ['frost', '雪山白狐'],
  ['ice', '滑雪企鹅'],
]
export function portrait(key) {
  const selected = portraits.find(([id]) => id === key) || portraits[0]
  return import.meta.env.BASE_URL + 'portraits/' + selected[0] + '.svg'
}
