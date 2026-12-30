# NewOJ 桌面版交付

用户要求每次完成桌面应用的功能或修复后发布一个稳定更新。除非用户本轮另有要求，按以下步骤交付。

1. 先核对 Lumina-2013/NewOJ 的最新稳定版本。提高 package.json 与 package-lock.json 的应用版本号，使用三段数字，保留已有版本的 EXE。
2. 在这台 Windows 发布电脑的原账户下执行 npm.cmd run desktop:prepare。该命令依次运行测试、生成 x64 安装包、签署更新清单并启动隔离环境核对。不要重新生成已固定的发布密钥，禁止上传私钥、令牌、用户配置和草稿。
3. 用已登录的 Ego 浏览器在 https://github.com/Lumina-2013/NewOJ/releases/new 创建 v版本号，填写中文更新说明。仅上传 release 下本版本的 EXE、同名 .exe.blockmap、.exe.sha256、latest.yml 和 newoj.json。等五个附件全部成功后发布为 Latest 正式版。没有账号权限或上传失败时保留本地文件，明确报告阻碍。
4. 如果 GitHub CLI 已用 Lumina-2013 登录，也可直接执行 npm.cmd run desktop:release 完成准备、草稿上传、检查和正式发布。可用 NEWOJ_RELEASE_NOTES 传入版本说明。已准备好的包用 node scripts/publish-update.mjs 发布，不重复打包。
5. 核对公开 latest 标签、两个清单、安装包实际哈希与至少一条加速线路。向用户给出发布链接、本地 EXE 和未验证项目。已发布的版本不覆盖，后续修复单独升版。

