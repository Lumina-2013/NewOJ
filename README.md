# NewOJ

[打开 NewOJ](https://lumina-2013.github.io/NewOJ/) · [直接试用编辑器](https://lumina-2013.github.io/NewOJ/#/work/demo/0)

面向 LBOJ 比赛作业的分屏工作台。静态站点自带示例练习、Markdown、CodeMirror、Clang 编译器和格式化工具。登录、学校作业和评测需要连接服务。

桌面 IDE 默认左右等宽。拖动中间分隔线调整宽度，双击恢复默认比例。聚焦分隔线后也可用左右方向键调整，按回车恢复默认比例。

在题面工具栏点击「复制题面」可复制 Markdown 原文、题目限制和全部样例，窄屏上显示剪贴板图标。题图以数据链接嵌入，部分 Markdown 阅读器可能会限制显示。复制内容不包含编辑器代码和自定义测试。

## 桌面版（Windows 安装包）

作者：周图南。

`release/NewOJ-Setup-1.3.4-x64.exe` 是可直接分发的 Windows 桌面安装包（约 142 MB），不需要安装 Node.js 或浏览器。双击按向导安装，默认装入当前用户目录，无需管理员权限，会创建桌面和开始菜单快捷方式。安装包未使用 Windows Authenticode 签名，请核对发布来源和 SHA-256。

桌面版内置界面、本地服务与 Clang WebAssembly 编译器，打开即用；登录 LBOJ、同步作业、提交和评测都走应用内置连接服务，不需要运行 `start.cmd` 或 `connect-pages.cmd`。它还提供：

- 跟随应用浅色/深色模式的标题栏，记住窗口位置、大小、最大化和界面缩放；
- 「文件 → 导入代码…」（Ctrl+O）、「导出代码…」（Ctrl+Shift+S），代码区底部有「导入代码」按钮，也支持把 `.cpp`/`.c` 文件拖进窗口（拖入时显示提示遮罩）；在首页导入会自动打开当前题目并替换草稿，支持 UTF-8 和 GBK 编码；
- 「视图」菜单缩放、全屏（F11）、重新加载；原生右键复制/粘贴；外部链接用系统浏览器打开；
- 评测完成且窗口不在前台时弹出 Windows 通知；关闭主窗口时最小化到系统托盘并继续在后台运行，点击托盘图标或再次启动 NewOJ 恢复窗口，右键托盘图标或「文件 → 退出」彻底退出；单实例运行，重复启动会激活已有窗口；
- **自动登录**（在「设置 → 桌面与更新 → 登录与启动」中开关，默认开启）：登录成功后使用 Windows 系统加密（Electron safeStorage）保存账号和密码，仅保存在本机 `%APPDATA%\NewOJ\credentials.bin`，不写入浏览器存储；下次启动自动重新登录。退出登录或关闭自动登录会清除保存的凭据。
- **全局脚本**（「设置 → 全局脚本」，仅桌面窗口模式可用）：面向长期后台运行的脚本，类似篡改猴的常驻脚本。支持 PowerShell、Node.js（支持导入 .js，兼容 require 与 import 写法）、批处理（cmd）和 Python；保存后立即在后台启动，之后每次打开 NewOJ 自动运行，无需手动管理，异常退出会自动重启。可在列表页点击「导入脚本」或直接把脚本文件拖入窗口导入，也可启用/停用、编辑、查看日志和删除。带 `// ==UserScript==` 头的篡改猴 / Tampermonkey 用户脚本会自动识别：保存后在后台隐藏的浏览器页面中按 `@match` 打开对应网站并注入运行，提供 `GM_getValue`、`GM_setValue`、`GM_registerMenuCommand`、`GM_openInTab`、`GM_notification`、`GM_setClipboard`、`GM_addStyle`、`GM_log`、`GM_xmlhttpRequest` 等接口，存储值保存在本机。脚本在独立进程中以当前 Windows 用户权限全局运行，可读写任意文件、访问网络并启动其他程序，权限较大，请只添加可信脚本。工作目录为用户主目录；Node.js 使用内置运行时，Python 需本机已安装并加入 PATH；脚本保存在 `%APPDATA%\NewOJ\scripts.json`。
- **浏览器模式**（在设置中开启，默认关闭）：像原版一样启动本地服务 `http://127.0.0.1:4317/` 并用浏览器打开，同时只驻留系统托盘。开启后会注册开机自启动（带 `--autostart` 参数静默启动托盘服务，不弹窗）；右键托盘图标可以在「桌面窗口模式 / 浏览器模式」之间切换、打开浏览器、打开数据目录或退出；
- 桌面版支持并行多源检查、下载续传、离线导入与签名验证。详见下方发布说明。
- 草稿、收藏和设置保存在 `%APPDATA%\NewOJ`，可从设置或「文件 → 打开数据目录」打开。

### 界面维护

- 登录页位于 `src/LoginPanel.vue`。开发者密码仅在本机校验。Max 是本次会话的界面标识，不授予学校或系统权限。登录请求在 `src/session.js` 中仅提取学校账号和密码。不要将真实密码放入源码、测试或更新说明。
- `src/coastPhysics.js` 管运动轨迹，`src/coastScarf.js` 管围巾形状和色块，`src/coastRail.js` 管列车与前景遮挡。图层共用 `src/coastArt.js` 的插画坐标。调整轨道尺寸时同步修改 `Cover.vue` 和 `cover.css` 的画布边界。
- 运行 `npm run build` 后可用 `npm run desktop:check-ui` 离线检查登录和列车遮挡。打包发布流程已包含这项检查。

从源码重新打包：

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run desktop:dist
```

脚本会构建前端、打包 Electron 主进程并生成当前版本的 `release/NewOJ-Setup-<版本号>-x64.exe`、`latest.yml` 和 `.blockmap`；默认使用 npmmirror 镜像下载 Electron 运行时与打包工具，也可通过 `ELECTRON_MIRROR`、`ELECTRON_BUILDER_BINARIES_MIRROR` 覆盖。开发预览用 `npm.cmd run desktop`。桌面版说明另见 `桌面版说明.txt`。

源码中的 `electron/` 为主进程、预加载与更新逻辑，`scripts/` 为图标、打包与发布脚本，`build/` 为桌面图标和安装器资源，`src/` 为 Vue 界面。桌面版需在 Windows 上运行 `npm.cmd run desktop:dist` 生成安装包；`npm.cmd run desktop:prepare` 还会执行测试、界面检查与更新清单签名（签名私钥不在仓库中，首次发布需按 `scripts/sign-update.ps1` 使用原发布账户）。推送到 `main` 会由 GitHub Actions 自动测试、构建并发布 GitHub Pages。

### 发布自动更新

- 在「设置 → 桌面与更新」中切换更新线路。自动择优会并行查询 GitHub、GitHub API、ghproxy.net、gh-proxy.com 和已设置的自建源。仅加速模式只走两条公共加速线路，适合无法直连 GitHub 的网络。公共加速服务仍依赖上游发布站点，线路可用性随网络变化。
- 自动更新默认开启。启动、唤醒、联网恢复和每 4 小时检查，失败后依次间隔 1、5、15、60 分钟重试。下载会试读小段文件测速，支持慢速换线和断点续传。下载完成后可以立即重启安装或等应用完全退出时安装。关闭自动更新后可手动检查并安装。
- 离线更新时把新版安装包与同一版本的 newoj.json 放在同一目录，在设置里选择清单。也可以放到桌面或下载目录等待检查。所有线路都需要有效的发布签名与一致的 SHA-512，安装前再次检查。首次使用或 1.1.1 及更早的旧版无法更新时，核验文件后手动覆盖安装一次。

发布者使用当前 Windows 用户下的 PowerShell 7。在 package.json 和 package-lock.json 提升版本后，运行 `npm.cmd run desktop:prepare` 测试、打包、签名并核对桌面端。首次发布使用的私钥由此 Windows 账户的 DPAPI 保护，保存在本机 %LOCALAPPDATA%\\NewOJ-Publisher。请保留原账户和发布环境，勿将私钥复制到项目，勿重新生成。客户端只内置公钥。更新清单签名与 Windows 安装包 Authenticode 签名互相独立。

在 [GitHub Releases](https://github.com/Lumina-2013/NewOJ/releases) 创建 v版本号，以稳定版发布安装包、.exe.blockmap、.exe.sha256、latest.yml 和 newoj.json。后两项分别供旧客户端和新客户端使用。已登录仓库所有者的 GitHub CLI 可用 `npm.cmd run desktop:release` 一次完成准备和发布，已准备好的同一包用 `node scripts/publish-update.mjs`。每次发布前核实目标仓库与版本，避免覆盖既有版本。

独立镜像可用任意可访问的 HTTPS 静态目录。先上传上述版本化文件，最后替换两个清单，清单建议禁用长时间缓存。在设置选择自建源并保存目录 URL，切回自动择优时仍会并行检查该源。旧版收不到更新时请手动升级至当前稳定版。

**网页用户**可以直接打开上面的链接。第一次运行 C/C++ 时会显示编译器加载进度，完成的文件会缓存在浏览器。要用学校账号，请下载项目并在 Windows 上双击 `connect-pages.cmd`。此脚本授权 https://lumina-2013.github.io 来源访问本机 4318 端口的连接服务，要求 Node.js 22.13 或更新版本。仅在信任该来源的情况下运行。它与 `start.cmd` 的本机版独立，两边分别登录。

## 本机使用

Windows 双击 `start.cmd`。首次安装需要 Node.js 22.13 或更高版本。浏览器打开 http://127.0.0.1:4317/ 后，保留运行服务的窗口，结束时按 Ctrl+C。如果端口已被同一个 NewOJ 占用，直接使用上面的网址即可。不要用文件浏览器直接打开 index.html。

也可在项目根目录用 PowerShell 执行以下命令。当前电脑已装好依赖并完成构建时，只需最后一条。

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run build
npm.cmd start
```

开发时可用 `npm.cmd run dev` 预览纯前端。连接服务默认仅信任上面的本机站点。如需调试登录，请在另一个终端用实际 Vite 地址设置 PAGES_ORIGIN，再运行 npm.cmd start。修改源码后重新构建，修改 bridge 或 server.mjs 后还要重启服务。

## 写题

点击「比赛作业」进入[完整列表](https://lumina-2013.github.io/NewOJ/#/assignments)，按名称、编号或状态查找，展开后可直接选题。点击欢迎图中的太阳或月亮切换场景，热气球、小猫和湖面也能互动。

题目列表会同步本人在该场比赛中的评测状态。已通过的题目会保留绿色对勾。学校只返回近期记录时，「暂无记录」表示本页未查到该题的提交。运行面板能识别题面中分开书写的样例，也能识别同一代码块里带有「输入：」「输出：」的成组数据。

- 首页显示作业、收藏和最近练习。练习日历按本机编辑或运行代码的日期记录。点击左上角的 NewOJ 回到首页。示例第一题带有可运行的 C++ 程序。
- Shift + Alt + F 格式化代码，Ctrl + Z 撤销。浏览器编译报错后，可点击定位按钮跳到报错行。
- 点击右上角头像登录。比赛作业目录按页同步。选择作业后，题单一次列出，题面逐个预读。点击题目可优先加载它。私有、未开放或需要额外口令的作业仍受原站权限限制。页面刷新后重新读取，最近使用的题面只在内存缓存。
- 拖动中线调整宽度，双击恢复。拖动测试区顶边调整高度。小屏用「题目」「写代码」切换。右侧可选择语言、全屏专注、调整字号、字体、缩进和换行。
- 编辑器设置中的「智能代码补全」可随时关闭，选择保存在当前浏览器。开启时会根据 C 或 C++、当前作用域、简单结构体和常见容器提供建议，支持头文件、函数调用和循环模板。补全在本地分析语法，复杂模板、别名和自动推导的类型可能识别不全。Ctrl + 空格手动触发补全，Tab 接受建议。Ctrl + F 查找。Ctrl + Enter 运行当前样例。点 + 添加自定义输入，可填预期输出。本地比较忽略首尾空白及行尾空白，不含特殊评测器。
- 本地编译和程序执行分别计时。代码与语言不变时，切换样例会复用最近一次成功编译的程序，每次执行都使用新的输入和运行环境。界面显示的毫秒数是本机执行耗时，与学校评测耗时可能不同。
- 代码按账号、比赛、题号和语言保存在浏览器 localStorage。退出不会清除草稿。公用电脑请留意隐私。
- 「运行」使用独立 Web Worker 内的 Clang WebAssembly，首次运行才加载约 29 MB 的本地资源。支持 GNU C17 和 GNU C++17，使用 libc++，常用万能头会在本地替换成一组标准头。仅适合常规算法题。执行时间、内存、整数宽度、扩展头文件及编译器细节可能与学校不同。
- 「提交代码」仅适用于已登录的学校题。确认后发送当时的源码原文，按学校表单选择 C/C++ 语言，学校是否提供相同的编译标准取决于该场比赛。若没有收到编号，先查「提交记录」，避免重复提交。记录按学校返回的最近一页筛选。只有学校提供数据时，才会显示分数、测试点、排名和积分。

## GitHub Pages

从仓库设置的 Pages 中选择 GitHub Actions 作为来源。推送到 main 后，`.github/workflows/pages.yml` 自动执行测试、构建并发布 `dist/`。使用相对路径和哈希路由，支持仓库子目录和题目链接刷新。

Pages 只运行前端。学校服务使用 HTTP，需要本机 Node 服务维护学校会话，避免 HTTPS 页面直接跨域访问学校。每台要使用学校功能的电脑都需要运行连接服务。除了双击脚本，也可运行以下命令。

```powershell
$env:PAGES_ORIGIN = 'https://lumina-2013.github.io'
node server.mjs --pages
```

访问 Pages 项目网址。浏览器如果询问本地网络访问权限，只有在信任整个来源下所有网页时才允许。同一来源下的其他页面可能接触此来源的存储。若校机策略阻止访问回环地址，使用本机网址。不要把本机服务暴露到公网，也不要配置通配来源。

如果学校有自主管理的可信 HTTPS 连接服务，可在构建时设置 `VITE_BRIDGE_ORIGIN` 为服务来源，或设置同名的 Actions 仓库变量。只填 HTTPS 来源，不含路径或密钥。服务需实现同样的 /api/ 接口并授权 Pages 来源。此配置会将登录信息发往该服务，使用前请核实登录框显示的地址。默认不使用远程中转。

## 接口和验证

- `bridge/parse.mjs` 将学校 HTML 转成 Markdown 分段，支持常见公式、表格、学校同域的常见位图和两类样例结构。外部图片、需要原站脚本动态生成的内容和附件可能无法还原。学校的脚本不会在新界面执行。
- `bridge/client.mjs` 维护上游会话。登录按学校表单执行 jsMd5 对应的处理及 CSRF 提交。密码不写入文件，学校 Cookie 留在 Node 内存，临时令牌存于当前标签页。退出、服务重启或约一小时无操作后会话失效。
- **学校连接使用未加密的 HTTP**，登录摘要、会话、代码和评测结果可能被窃听或篡改。仅在可信网络中使用。避免使用在其他网站复用的密码。
- `npm.cmd test` 使用本地固定样例和模拟的学校响应，不使用真实凭据，不创建提交记录。学校改版后可能需要调整上述两个文件。提交前请核对学校、题号和语言。
- `src/App.vue` 管理分屏、交互和评测视图，`src/Editor.vue` 配置 CodeMirror，`src/compile.js` 运行本地编译器，`src/session.js` 负责同步与会话，`server.mjs` 提供本机静态文件与接口。
- 界面使用 Vue、Lucide、Figtree、JetBrains Mono 和 Fira Code。公式使用 KaTeX，转换和清理使用 Turndown、Markdown It、DOMPurify 等。编译器来自 @live-codes/clang-wasm。发行时保留 dist 中的 OFL.txt、THIRD-PARTY.txt 和 CLANG-NOTICES.md。

