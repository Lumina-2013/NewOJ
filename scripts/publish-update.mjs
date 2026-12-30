// Run after desktop:prepare. Publishing is intentionally separate from local builds.
import { spawnSync } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { authenticate, matches, compare } from '../electron/update.mjs'

const root = resolve(import.meta.dirname, '..')
const repo = 'Lumina-2013/NewOJ'
const release = resolve(root, 'release')
const { version } = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'))
const tag = 'v' + version
const title = process.env.NEWOJ_RELEASE_TITLE?.trim() || 'NewOJ ' + version
const target = process.env.NEWOJ_RELEASE_TARGET?.trim() || 'main'
const m = authenticate(await readFile(resolve(release, 'newoj.json'), 'utf8'))
if (m.version !== version || !(await matches(resolve(release, m.file), m)))
  throw Error('请重新打包并签署清单')
const names = [m.file, m.file + '.blockmap', m.file + '.sha256', 'latest.yml', 'newoj.json']
const paths = names.map((name) => resolve(release, name))
const sizes = await Promise.all(paths.map(async (path) => (await stat(path)).size))
const latest = await readFile(resolve(release, 'latest.yml'), 'utf8')
if (!latest.includes(m.sha512) || !latest.includes(m.file)) throw Error('旧版更新清单与安装包不匹配')
function gh(...args) {
  const result = spawnSync('gh', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    windowsHide: true,
  })
  if (result.error?.code === 'ENOENT') {
    console.log(
      '当前没有 GitHub CLI。请在已登录的浏览器创建 https://github.com/' +
        repo +
        '/releases/new ，标签 ' +
        tag +
        '，上传以下文件并发布为最新稳定版。'
    )
    console.log(paths.join('\n'))
    process.exit(2)
  }
  if (result.error || result.status !== 0) throw Error('GitHub 操作未完成，请检查权限、网络及草稿。')
  return result.stdout.trim()
}
if (gh('api', 'user', '--jq', '.login').toLowerCase() !== 'lumina-2013')
  throw Error('需要仓库所有者 Lumina-2013 的 GitHub 登录')
const previous = JSON.parse(
  gh('release', 'list', '-R', repo, '--limit', '100', '--json', 'tagName,isDraft,isPrerelease')
)
if (
  previous.some(
    (x) =>
      x.tagName === tag ||
      (!x.isDraft &&
        !x.isPrerelease &&
        /^v\d+\.\d+\.\d+$/.test(x.tagName) &&
        compare(x.tagName.slice(1), version) >= 0)
  )
)
  throw Error('请先检查现有草稿或提高版本号，避免覆盖发布。')
const notes =
  process.env.NEWOJ_RELEASE_NOTES?.trim() ||
  'Windows x64。首次安装请下载 ' + m.file + '。离线更新请同时下载 newoj.json。'
gh(
  'release',
  'create',
  tag,
  ...paths,
  '--repo',
  repo,
  '--target',
  target,
  '--title',
  title,
  '--notes',
  notes,
  '--draft'
)
function checkAssets() {
  const assets = JSON.parse(gh('release', 'view', tag, '--repo', repo, '--json', 'assets')).assets
  if (
    assets.length !== names.length ||
    !names.every((name, i) =>
      assets.some((a) => a.name === name && a.size === sizes[i] && a.state === 'uploaded')
    )
  )
    throw Error('上传文件不完整，请检查 Release 附件')
}
checkAssets()
gh('release', 'edit', tag, '--repo', repo, '--draft=false', '--latest')
checkAssets()
if (gh('api', 'repos/' + repo + '/releases/latest', '--jq', '.tag_name') !== tag)
  throw Error('未被标记为最新稳定版')
console.log('https://github.com/' + repo + '/releases/tag/' + tag)
