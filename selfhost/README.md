# TASKMAN 自托管版更新

适用于已在 `/opt/taskman` 运行、已修复登录页的 v71 版，以及已安装账户功能的同版站点。主机需要 Bash、curl、flock、GNU coreutils、tar 和 Docker Compose。程序通过本机 443 端口和现有域名检查站点的 HTTPS 状态。这个工具只更新现有部署。

已经安装更新器的主机直接执行 `taskman update`，然后用 `taskman version` 确认版本。

第一次用 root 登录主机，确认网页没有待同步的修改，再执行以下命令。请在操作完成前保持 SSH 连接。

```bash
d=$(mktemp -d) && cd "$d" &&
curl -q -fsSL https://raw.githubusercontent.com/GeorgeChen0821/TASKMAN/v1.3.5/selfhost/taskman -o taskman &&
echo 'bdd22f4a55c5d8e39792796fdab0ddcf0c193b0b13f601780e3e9843418eeb88  taskman' | sha256sum -c - &&
bash taskman install
```

首次安装将升级到 v1.3.5 并安装 `/usr/local/bin/taskman`。以后运行 `taskman update` 检查并安装本发布分支的最新版本，运行 `taskman version` 查看当前程序版本。同版本无需重启。升级时站点会短暂中断。

更新器检查本地程序指纹，校验压缩包 SHA-256，沿用现有域名和 OAuth 回调。程序备份位于 `/opt/taskman/backup-*`，SQLite 在线备份位于原数据卷内的 `/data/backup-*.db`。更新器只重建 taskman 服务。若构建或健康检查失败，会尝试恢复原文件及本地旧镜像，保留数据库中的最新写入。若提示恢复失败，请保留备份，检查构建日志及 `docker compose -p taskman logs --tail=50 taskman`。不要删除数据卷。

v1.1.0 可在左下角账户菜单修改用户名或密码。修改成功后所有设备均需重新登录，并重新授权 ChatGPT 连接。升级本身不会修改登录凭据。

## 用户管理

已安装更新器的服务器执行 `taskman update` 即可。保留现有管理员及用户密码，无需重新指定管理员。

- 网页后台新建用户和重置密码均由管理员输入密码并再次确认，长度 12 至 256 位。成功后不回显密码。服务器首次部署及独立命令行工具的密码流程保持原样。
- 正常和已停用的普通账号均可删除。必须输入对应用户名确认。系统管理员不能删除自己。
- 删除会移除账号及其拥有的看板和任务，撤销登录、MCP 授权、协作权限及该账号的公开链接。其他用户拥有的看板保留。历史备份不随账号删除。若只是临时暂停访问，请使用停用功能。

## 系统管理员与用户管理

升级前请确认已完成同步。已安装更新器的服务器用 SSH 执行以下命令，按提示输入要指定为系统管理员的现有 TASKMAN 用户名。

```bash
taskman update && cd /opt/taskman && read -rp "TASKMAN 管理员用户名: " tmuser && docker compose -p taskman exec -T taskman node server.mjs set-admin "$tmuser"
```

更新器会先备份数据库和程序，再重启 TASKMAN。登录框下方新增「管理员页面」入口，也可以访问本站的 `/admin`。使用指定用户的现有密码单独登录后台，有效期 15 分钟。后台和工作区分别退出，请在使用后点击「退出后台」。

- 可查看用户名、看板数量、账号状态，新建用户、重置密码、强制下线、停用或重新启用普通账号。
- 系统管理员不直接获得其他用户的私人看板权限。重置密码能让持有新密码的人登录目标账号，请慎用。新密码保存后不会回显，请私下传递，并提醒用户首次登录后修改。
- 强制下线、重置和停用都会撤销该账号的网页会话和 MCP 授权。停用保留数据和成员关系，已有公开链接仍然有效。
- 后台不能停用、重置或替换系统管理员。每个站点只有一位系统管理员，改名后权限随账号保留。再次运行 `set-admin` 会把管理权交给指定用户，并结束旧后台会话。不会依据用户名或看板管理权限自动授权。

## v1.2.0 多账号与看板权限

升级后首次启动会在原 SQLite 数据库添加 `dashboards` 和 `dashboard_members` 两张表。旧看板按原工作空间归属，成员列表默认为空。原账号、密码、看板数据、MCP 授权、公开链接均保留。备份包含敏感数据，请限制访问。

管理员在服务器上为每个人创建独立登录账号。以下示例把 `alice` 替换为希望创建的用户名，使用 1 至 32 位英文字母、数字、下划线或连字符。

```bash
cd /opt/taskman && docker compose -p taskman exec -T taskman node server.mjs create alice
```

生成的随机密码只显示一次。请私下交给对应用户，首次登录后在左下角账户菜单修改密码。当前没有开放自行注册。

在 Dashboard 的「…」或「分享」中打开「成员权限」，从下拉列表选择账号和角色，再点击「添加」并确认。列表只向看板所有者和管理成员展示，自动排除所有者、已有成员和已停用账号。成员登录后从侧栏「与我共享」进入。已打开的页面会在后台轮询，刷新可立即获取最新权限。服务器会逐次核对权限，撤销后旧页面也不能提交修改。已读到或自行保存的内容无法收回。

| 角色 | 能做什么 |
| --- | --- |
| 浏览 | 查看本看板内容，包括归档、备注、参考图 |
| 编辑 | 另可增删和修改任务、分组和分类 |
| 管理 | 另可添加、变更或移除浏览和编辑成员 |
| 所有者 | 另可任免管理者，重命名或删除看板，管理公开链接 |

成员权限和免登录的「公开只读链接」分开管理。移除成员后如需彻底关闭公开访问，请同时停止该看板的公开链接。MCP 继续只访问授权账号自己的工作空间。删除看板会清除成员授权，即使撤销删除也要重新授权。恢复 JSON 备份会生成新的看板标识，不会恢复成员关系。

## 后续发布

从本分支构建，始终保留示例域名及通用回调配置。勿打包生产目录。运行 `npm ci && npm run build && (cd reader && node build.mjs) && node selfhost/prepare.mjs && node --test test.mjs selfhost/*.test.mjs` 后，在 selfhost 目录执行以下步骤，将示例版本替换为新版本号。

```bash
version=1.3.6
printf '%s\n' "$version" > VERSION
tar --mtime=@0 --owner=0 --group=0 --numeric-owner --mode=644 -czf release/taskman.tar.gz VERSION server.mjs main.mjs viewer.mjs
echo "$version $(sha256sum release/taskman.tar.gz | cut -d' ' -f1)" > release/latest
```

只打包上述四个文件。发布前完成隔离测试及敏感信息检查。版本标签 `vX.Y.Z` 和 `taskman-updates` 分支应指向相同发布提交，先发布标签再推进分支。更新器从该分支读取版本号和摘要，从版本标签读取压缩包，信任本仓库的发布权限。旧版更新器仅适用程序模块更新，需要迁移数据库、更新基础设施或更改更新器时请另行安排。
