# Q Workspace

私密托管版。需使用 Sites 的身份验证和名为 BUCKET 的 R2 存储绑定。每位用户拥有单独的 JSON 工作空间，内含任务和参考图。仅使用 Sites 注入的用户身份，不能将 Worker 直接暴露为信任外部请求头的独立服务。

首次使用时在旧页面「工作区设置」中导出 JSON，然后在新站点导入。导入工作区会替换云端内容，先导出已有内容。此版本不连接 Notion。任务内容与图片合计限制约 245 万个 UTF-16 码元。请定期导出备份。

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
