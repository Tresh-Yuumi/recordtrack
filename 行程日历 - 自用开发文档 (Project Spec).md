# RecordTrack 项目文档

> **当前状态**：主要版本部署在自有 ECS，使用 Node.js + SQLite；Vercel + Supabase 仅作为迁移期回退。
>
> **主要入口**：ECS 上配置的正式域名。为避免公开运行信息，仓库不记录具体域名。
>
> **核心目标**：记录多位艺人的行程，支持日历、列表、筛选、月度卡片、图片、hashtag、快速录入和备份。

## 1. 当前架构

```text
用户浏览器
    │ HTTPS
    ▼
Nginx（80/443）
    ├── Vue 静态文件：/var/www/recordtrack
    ├── /uploads/* → /opt/recordtrack/uploads
    └── /api/* → 127.0.0.1:3100
                       │
                       ▼
                 Node.js API（PM2）
                       │
                       ▼
            /opt/recordtrack/data/recordtrack.sqlite
```

| 类别 | 当前选型 | 说明 |
| :--- | :--- | :--- |
| 前端 | Vue 3 + Vite | 单页应用 |
| UI | Naive UI | 表单、弹窗和提示 |
| 日历 | FullCalendar v6 | 月历及跨日期行程 |
| API | Node.js + Express | 仅监听 ECS 本机 |
| 数据库 | SQLite（WAL） | 艺人、行程和图片地址 |
| 图片 | ECS 本地目录 | 由 Nginx 直接提供 |
| 进程管理 | PM2 | 进程名为 `recordtrack-api` |
| 反向代理 | Nginx | HTTPS、静态文件和 API |
| AI解析 | DeepSeek API | 仅快速录入时访问外部服务 |
| 回退系统 | Vercel + Supabase | 暂时保留，不与 ECS 自动同步 |

## 2. 主要目录

| 内容 | ECS路径 |
| :--- | :--- |
| 服务端程序 | `/opt/recordtrack/app` |
| SQLite数据库 | `/opt/recordtrack/data/recordtrack.sqlite` |
| 上传图片 | `/opt/recordtrack/uploads` |
| 本地备份 | `/opt/recordtrack/backups` |
| 前端静态文件 | `/var/www/recordtrack` |
| 服务端环境变量 | `/opt/recordtrack/app/.env` |

SQLite运行期间可能出现 `-wal` 和 `-shm` 文件，这是正常现象。不要在服务运行时单独删除它们。

## 3. 数据模型

### artists

保存艺人名称、标识符号和颜色。

### events

主要字段包括：

- `artist_ids` / `artist_id`
- `title`
- `type`
- `category`
- `is_all_day`
- `start_date` / `end_date`
- `start_time` / `end_time`
- `location`
- `notes`
- `hashtags`
- `image_urls`
- `card_image_url`
- `created_at`

数组字段在 SQLite 中以 JSON 文本保存，由服务端统一序列化和解析。

## 4. 权限模型

- 入口提供“查看行程”和“管理行程”。
- 查看模式不需要密码，只能读取。
- 管理模式使用服务端密码和签名 Cookie。
- 新增、编辑、删除、导入、图片上传及 AI 快速录入均要求管理会话。
- API 只监听 `127.0.0.1:3100`，公网请求必须经过 Nginx。
- `.env` 权限应为 `600`，真实密钥不得提交到 Git。

## 5. 环境变量

ECS服务端使用：

```env
NODE_ENV=production
HOST=127.0.0.1
PORT=3100
DATABASE_PATH=/opt/recordtrack/data/recordtrack.sqlite
UPLOAD_DIR=/opt/recordtrack/uploads
BACKUP_DIR=/opt/recordtrack/backups
ADMIN_PASSWORD=<PRIVATE_PASSWORD>
ADMIN_SESSION_SECRET=<RANDOM_SECRET>
COOKIE_SECURE=true
DEEPSEEK_API_KEY=<PRIVATE_KEY>
DEEPSEEK_MODEL=deepseek-v4-flash
```

ECS前端必须在构建时设置：

```env
VITE_DATA_BACKEND=sqlite
```

仓库中的 `.env.ecs.example` 只提供字段模板，不保存真实值。

## 6. 本地验证与构建

```powershell
npm.cmd ci
npm.cmd test
$env:VITE_DATA_BACKEND='sqlite'
npm.cmd run build
```

不设置 `VITE_DATA_BACKEND=sqlite` 时，构建仍使用旧 Supabase适配器，供回退部署使用。

## 7. ECS运行维护

```bash
pm2 status
pm2 logs recordtrack-api --lines 100 --nostream
curl http://127.0.0.1:3100/api/health
free -h
```

健康接口正常返回：

```json
{"ok":true}
```

PM2进程列表变更后执行：

```bash
pm2 save
```

## 8. 数据迁移与备份

导入 Supabase JSON，并尝试将图片下载到 ECS：

```bash
npm run import:backup -- /path/to/backup.json --download-images
```

手动生成 SQLite一致性备份和图片备份：

```bash
npm run backup:local
```

服务器内备份不能替代异地备份。应定期将备份下载到本地或复制到独立存储。

## 9. 新旧系统关系

ECS 与 Vercel/Supabase 是两套独立数据源，不会自动同步。

- 日常新增和编辑应只在 ECS 主版本进行。
- Vercel与 Supabase暂时作为回退保留。
- 切勿同时在两个版本中编辑，否则数据会分叉。
- 停用旧系统前，应再次导出 ECS 数据并验证异地备份。

## 10. 部署说明

完整部署、Nginx示例和备份命令见：

- `docs/ecs-sqlite-deployment.md`
- `docs/Vercel部署教程.md`（旧版回退）
- `docs/viewer-admin-deployment.md`（旧版回退）
