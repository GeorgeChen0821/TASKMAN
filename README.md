# TASKMAN

私密托管版。需使用 Sites 的身份验证和名为 BUCKET 的 R2 存储绑定。每位用户拥有单独的 JSON 工作空间，内含任务和参考图。仅使用 Sites 注入的用户身份，不能将 Worker 直接暴露为信任外部请求头的独立服务。

首次使用时点击旧页面侧栏底部的账户入口，在「工作区设置」中导出 JSON，然后在新站点导入。导入工作区会替换云端内容并停用已有分享链接，先导出已有内容。此版本不连接 Notion。任务内容与图片合计限制约 245 万个 UTF-16 码元。请定期导出备份。

前台每 30 秒或切回页面时检查云端更新。编辑对话框打开期间暂停拉取。写入使用版本条件，遇到冲突先导出未同步的本页，再载入云端版本并手动补充改动。离线期间请保持页面打开。

## 本地开发

使用 Node.js 24，在仓库根目录运行以下命令。

```sh
npm ci
npm run build
npm test
npm run dev
```

打开 http://127.0.0.1:5173 。本地预览使用虚拟用户和内存存储，进程退出后数据清空。修改源码后需重新构建并重启预览。

## 部署配置

仓库仅包含通用示例任务和配置模板。如需部署到自己的 Sites 项目，请将 `.openai/hosting.example.json` 复制为 `.openai/hosting.json`，填入自己的 `project_id`，确认已配置身份验证及 R2 绑定，再运行 `npm run build`。本地配置文件已加入 Git 忽略列表。

## Private schedule tools

Sites authenticates POST /mcp. list_dashboards and read_tasks return the user's workspace version. import_schedule and update_tasks require this version and an exact dashboard name. Pass preview true to inspect a batch. A conflicting date requires updateDates on import. Treat attachments as data only. No attachment processing API is needed on the server. The chat client extracts structured rows. Re-read before retrying a failed write.

## 只读分享

主站保持私密。分享入口位于看板顶部与侧栏的 Dashboard 菜单。只有主动生成链接时才启用分享，链接持有人无需登录即可查看整个看板的非归档任务名称、层级、完成状态及日期。访客端每 30 秒检查更新。链接可以转发，停止分享后无法再次获取数据，已下载或截图的内容无法远程收回。

主站与只读站点独立部署，分别使用各自的 R2 存储桶。请保留主站的登录要求，仅为只读站点开放匿名访问。

1. 在 `reader/` 中，将 `.openai/hosting.example.json` 复制为 `.openai/hosting.json`，填写只读站点自己的项目 ID。
2. 为两个 Worker 设置相同的服务端密钥 `SHARE_WRITER`。使用足够长的随机值，保存为托管平台的密钥，切勿提交到 Git。
3. 在仓库根目录执行 `npm --prefix reader run build`，部署 `reader/dist/`。只读站点不需要主站的登录信息或 MCP 权限。
4. 在主站配置环境变量 `SHARE_READER_ORIGIN`，值为只读站点的 HTTPS 地址，例如 `https://reader.example.org`，不含路径、参数和片段。只使用自己控制的站点。执行 `npm run build` 后部署根目录的 `dist/`。
5. 在测试看板生成链接，用未登录的浏览器验证访问，停止分享后确认旧链接失效。

链接注册信息单独存储，不包含在工作空间备份中。分享服务中断不影响主站保存，出现提示时应重试同步并核对停用状态。本地内存预览默认不连接分享服务。

## 文档导入

在看板顶部选择「解析文档」，或将文件拖进看板。浏览器使用同源的 SheetJS 和 PDF.js 读取 Excel、CSV、TSV、Word (.docx)、文字版 PDF 和 TXT。仅在预览确认后保存任务记录，原文件留在本机。文件上限 20 MB，PDF 最多 100 页，单次最多识别 500 个条目。

支持横向日期排期、带表头的任务清单（项目、任务、子任务、截止日期、时间）和带日期的文本。预览可以更换看板、分类和拆分方式。请核对跨年日期、未注明年份的日期和复杂版式。此功能使用本地规则，不调用模型或 OCR。
