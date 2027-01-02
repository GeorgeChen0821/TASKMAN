# TASKMAN 自托管版更新

适用于已在 `/opt/taskman` 运行、已修复登录页的 v71 版，以及已安装账户功能的同版站点。主机需要 Bash、curl、flock、GNU coreutils、tar 和 Docker Compose。程序通过本机 443 端口和现有域名检查站点的 HTTPS 状态。这个工具只更新现有部署。

第一次用 root 登录主机，确认网页没有待同步的修改，再执行以下命令。请在操作完成前保持 SSH 连接。

```bash
d=$(mktemp -d) && cd "$d" &&
curl -q -fsSL https://raw.githubusercontent.com/GeorgeChen0821/TASKMAN/v1.1.0/selfhost/taskman -o taskman &&
echo '9e3fa3655c1acec9c426be1415acd9cd15a876aac1d675f58a6424eb330863ff  taskman' | sha256sum -c - &&
bash taskman install
```

首次安装将升级到 v1.1.0 并安装 `/usr/local/bin/taskman`。以后运行 `taskman update` 检查并安装本发布分支的最新版本，运行 `taskman version` 查看当前程序版本。同版本无需重启。升级时站点会短暂中断。

更新器检查本地程序指纹，校验压缩包 SHA-256，沿用现有域名和 OAuth 回调。程序备份位于 `/opt/taskman/backup-*`，SQLite 在线备份位于原数据卷内的 `/data/backup-*.db`。更新器只重建 taskman 服务。若构建或健康检查失败，会尝试恢复原文件及本地旧镜像，保留数据库中的最新写入。若提示恢复失败，请保留备份，检查构建日志及 `docker compose -p taskman logs --tail=50 taskman`。不要删除数据卷。

v1.1.0 可在左下角账户菜单修改用户名或密码。修改成功后所有设备均需重新登录，并重新授权 ChatGPT 连接。升级本身不会修改登录凭据。

## 后续发布

从本分支构建，始终保留示例域名及通用回调配置。勿打包生产目录。运行 `npm ci && npm test && npm run build && (cd reader && node build.mjs) && node selfhost/prepare.mjs` 后，在 selfhost 目录执行以下步骤，将示例版本替换为新版本号。

```bash
version=1.1.1
printf '%s\n' "$version" > VERSION
tar --mtime=@0 --owner=0 --group=0 --numeric-owner --mode=644 -czf release/taskman.tar.gz VERSION server.mjs main.mjs viewer.mjs
echo "$version $(sha256sum release/taskman.tar.gz | cut -d' ' -f1)" > release/latest
```

只打包上述四个文件。发布前完成隔离测试及敏感信息检查。版本标签 `vX.Y.Z` 和 `taskman-updates` 分支应指向相同发布提交，先发布标签再推进分支。更新器从该分支读取版本号和摘要，从版本标签读取压缩包，信任本仓库的发布权限。旧版更新器仅适用程序模块更新，需要迁移数据库、更新基础设施或更改更新器时请另行安排。
