# OpenBuddy 架构说明

## 1. 总体结构

```text
┌────────────────────────────────────────────────────────────┐
│ Electron 主进程 (electron/main.cjs)                        │
│  单实例锁 · BrowserWindow · 原生菜单 · IPC · 外链拦截        │
│  启动内嵌 server（随机空闲端口）与定时任务调度器             │
└───────────────┬────────────────────────────────────────────┘
                │ http://127.0.0.1:<port>
┌───────────────▼────────────────────────────────────────────┐
│ Web 前端 (React 18 + Vite + TypeScript)                    │
│  App.tsx  → 路由(hash) → 登录 / 设置 / 各功能页面           │
│  lib/state.tsx 全局状态 · SSE 实时事件 · 弹窗/确认/Toast    │
│  components/ 业务页面与组件 · app.css 设计系统               │
└───────────────┬────────────────────────────────────────────┘
                │ /api/*  SSE /api/events
┌───────────────▼────────────────────────────────────────────┐
│ 本地 Express 服务 (server/index.js)                        │
│  会话 Cookie 鉴权 · 路由 · 文件上传与下载 · 静态资源回落     │
│  lib/                                                      │
│   agent.js       本地对话引擎（OpenBuddy Lite）+ 模型调用   │
│   tools.js       工具集（文件/命令/网络/文档生成）           │
│   permissions.js 权限模式、路径沙箱、审批流                 │
│   security.js    敏感信息检测、审计日志、命令危险等级        │
│   memory.js      记忆存储、分类、自动提取                   │
│   scheduler.js   Cron 解析、调度、运行记录                  │
│   tasks.js       任务摘要与统计                             │
│   store.js       原子化 JSON 存储 + 默认值                  │
│   defaults.js    种子数据（专家/技能/连接器/灵感/模型等）    │
│   docgen.js      Word / PPT / Excel 生成                    │
│   search.js      网页检索封装                               │
│   remote.js      远程助理配对与安全校验                     │
│   experts.js     专家/技能聚合与自定义                      │
│   ...                                                      │
└───────────────┬────────────────────────────────────────────┘
                │
      ~/.openbuddy/{data,files,logs}
```

## 2. 前端路由

使用 hash 路由（`#/...`），无需服务器重写支持：

| 路由 | 页面 |
| --- | --- |
| `#/home` | 欢迎页、输入框、灵感建议 |
| `#/task/:id` | 任务对话页 |
| `#/experts?tab=experts\|skills\|connectors` | 专家 · 技能 · 连接器 |
| `#/scheduled` | 定时任务 |
| `#/library` | 资料库 |
| `#/discover` | 发现 |
| `#/projects` | 我的项目 |
| `#/service/:id` | 连接器配置页（email / tencent-doc / ima / lexiang） |
| `#/inspiration` | 灵感广场 |
| `#/discover-app/:id` | 应用详情 |
| `#/assistant` | 远程助理 |
| `#/settings/:tab` | 设置中心（独立页面，桌面端在应用内显示） |
| `#/share/:token` | 对话分享页（公开） |
| `#/share-library/:token` | 资料库分享页（公开） |
| `#/invite/:code` | 邀请落地页（公开） |

## 3. 后端 API 摘要

所有接口统一返回 `{ ok: true, ... }` 或 `{ ok: false, error, code }`。除健康检查、登录、公开分享与评论外均需登录会话。

- 认证：`POST /api/login`、`POST /api/logout`、`GET /api/session`
- 引导：`GET /api/bootstrap`（设置、会话、任务摘要、专家、技能、连接器、资料库、定时任务、项目、通知、应用等）
- 设置：`GET /api/settings`（由引导数据返回）、`PATCH /api/settings`、`POST /api/settings/reset`
- 任务：`GET/POST /api/tasks`、`GET/PATCH/DELETE /api/tasks/:id`、`POST /api/tasks/:id/messages`、`/api/tasks/:id/stop`、`/api/tasks/:id/retry`、`/api/tasks/:id/share`、`/api/tasks/:id/compact`、`/api/tasks/:id/plan`、`/api/tasks/:id/edit-message`、`/api/tasks/:id/artifacts/:artifactId/save`、`/api/tasks/:id/changes/:changeId/undo`
- 实时事件：`GET /api/events`（SSE：消息增量、工具事件、任务状态、通知、分享更新等）
- 审批与权限：`GET /api/approvals`、`POST /api/approvals/:id/resolve`
- 上传与文件：`POST /api/uploads`（multipart）、`GET /api/files/download`、`/api/files/preview`、`/api/files/raw`、`POST /api/files/reveal`、`GET /api/fs/list`、`/api/fs/search`、`POST /api/fs/folder`
- 资料库：`GET/POST /api/library`、`POST /api/library/upload`、`GET/PATCH/DELETE /api/library/:id`、`/api/library/:id/share`、`/api/library/:id/comments`、`/api/library/:id/collaborators`、公开分享 `GET /api/library/shared/:token` 与 `POST /api/library/shared/:token/comments`
- 定时任务：`GET/POST /api/scheduled`、`PATCH/DELETE /api/scheduled/:id`、`POST /api/scheduled/:id/run`、`POST /api/scheduled/next`
- 记忆：`GET/POST /api/memory`、`PATCH/DELETE /api/memory/:id`、`POST /api/memory/cleanup`
- 专家/技能/连接器：`GET/POST /api/experts`、`PATCH/DELETE /api/experts/:id`、`GET/POST /api/skills`、`PATCH/DELETE /api/skills/:id`、`GET/POST /api/connectors`、`PATCH/DELETE /api/connectors/:id`
- 模型：`GET/PATCH /api/models`、`POST /api/models/test`
- 账户与积分：`PATCH /api/account`、`POST /api/account/credits/claim`、`/api/account/credits/checkin`、`/api/account/credits/buy`、`/api/account/upgrade`、`/api/account/invite/simulate`
- 数据：`GET/POST /api/data/export`、`POST /api/data/import`、`POST /api/data/cleanup`、`GET /api/data/storage`
- 分组、项目、应用、服务、分享、通知、反馈：`/api/groups`、`/api/projects`、`/api/apps`、`/api/services`、`/api/shares`、`/api/notifications`、`/api/feedback`
- 其他：`GET /api/update/check`、`GET /api/app/check-update`、`GET /api/agreements/:type`、`POST /api/app/autostart`、`POST /api/open-external`、`GET /api/health`

## 4. 本地对话引擎（OpenBuddy Lite）

`server/lib/agent.js` 提供无网络依赖的本地推理与工具调用闭环：

1. 解析用户消息与附件（文本预览、文档提取）。
2. 匹配技能/专家/连接器指令与计划模式。
3. 通过权限模块校验工具调用（文件读写、命令执行、网页搜索、文档生成）。
4. 生成回复（流式分片写入任务消息并广播 SSE）；支持标题自动生成、记忆自动提取、任务压缩与产物保存。
5. 当配置了外部 OpenAI 兼容模型时，将对话与可用工具转发给该接口；流式解析失败时回退到本地引擎。

模型档位对应不同的回答深度/长度策略，界面以相对消耗倍率展示。

## 5. 权限模型

- 工作区路径经 `safeUserPath` 规范化后限定在允许目录内。
- 每个任务记录 workspace 与 trustStatus；新工作区需用户信任后才可执行受限操作。
- 权限模式（默认 / 完全访问）与命令审批对破坏性命令生效；待审批请求会挂起并广播到界面，由用户允许或拒绝。
- 审计日志记录在设置中，可在「设置 → 安全」查看和清空。

## 6. 数据与持久化

`store.js` 按集合存储为 `data/*.json`，写入使用临时文件 + rename 原子替换，读取带默认值合并，避免数据文件损坏。`files/` 保存上传文件与导出产物。`OPENBUDDY_HOME` 可用于隔离测试环境或便携运行。

## 7. 设计系统

视觉变量集中在 `web/src/app.css`：浅色/深色主题、强调色、字号档位（1–6）、皮肤，以及卡片、弹窗、输入框、标签、开关、Toast、Markdown、代码高亮等基础样式。图标使用 `lucide-react`。

## 8. 桌面端

`electron/main.cjs` 在启动时导入 `server/index.js` 并通过端口 0 启动服务，随后创建窗口加载本地 URL。`preload.cjs` 通过 `contextBridge` 暴露 `window.openbuddy`，页面在检测到桌面环境时使用原生文件夹选择、设置窗口与系统外链打开，在浏览器环境中自动退化为 Web API。
