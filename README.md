# NewOJ

[打开 NewOJ](https://lumina-2013.github.io/NewOJ/) · [直接试用编辑器](https://lumina-2013.github.io/NewOJ/#/work/demo/0)

面向 LBOJ 比赛作业的分屏工作台。静态站点自带示例练习、Markdown、CodeMirror、Clang 编译器和格式化工具。登录、学校作业和评测需要连接服务。

在题面工具栏点击「复制题面」可复制 Markdown 原文、题目限制和全部样例，窄屏上显示剪贴板图标。题图以数据链接嵌入，部分 Markdown 阅读器可能会限制显示。复制内容不包含编辑器代码和自定义测试。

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

- 首页显示作业、收藏和最近练习。练习日历按本机编辑或运行代码的日期记录。点击左上角的 NewOJ 回到首页。示例第一题带有可运行的 C++ 程序。
- Shift + Alt + F 格式化代码，Ctrl + Z 撤销。浏览器编译报错后，可点击定位按钮跳到报错行。
- 点击右上角头像登录。比赛作业目录按页同步。选择作业后，题单一次列出，题面逐个预读。点击题目可优先加载它。私有、未开放或需要额外口令的作业仍受原站权限限制。页面刷新后重新读取，最近使用的题面只在内存缓存。
- 拖动中线调整宽度，双击恢复。拖动测试区顶边调整高度。小屏用「题目」「写代码」切换。右侧可选择语言、全屏专注、调整字号、字体、缩进和换行。
- Ctrl + 空格触发单词、关键词、模板补全，Tab 接受建议。Ctrl + F 查找。Ctrl + Enter 运行当前样例。点 + 添加自定义输入，可填预期输出。本地比较忽略首尾空白及行尾空白，不含特殊评测器。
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

