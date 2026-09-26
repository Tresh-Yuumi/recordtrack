# 查看模式与管理模式

> 当前主版本运行在 ECS + SQLite。本文首先说明当前部署；文末保留 Vercel + Supabase旧版说明。

## 当前 ECS版本

### 权限

- 查看模式无需密码，只能读取行程。
- 管理模式需要输入管理密码。
- 管理会话使用服务端签名 Cookie，默认保存30天。
- 新增、编辑、删除、导入、图片上传和 AI快速录入均由 Node.js API校验权限。

### 服务端变量

真实值只保存在 ECS 的 `/opt/recordtrack/app/.env`：

- `ADMIN_PASSWORD`
- `ADMIN_SESSION_SECRET`
- `COOKIE_SECURE=true`
- `DEEPSEEK_API_KEY`
- `DEEPSEEK_MODEL`
- `DATABASE_PATH`
- `UPLOAD_DIR`
- `BACKUP_DIR`

这些变量不要添加 `VITE_` 前缀，也不要提交到 Git。

### 使用方式

- 主入口使用 ECS 上配置的正式域名，仓库不记录具体地址。
- `/?mode=view` 可直接进入查看模式，适合分享。
- 点击“退出管理”可立即清除管理会话。

### 本地联调

前端构建或开发时设置：

```powershell
$env:VITE_DATA_BACKEND='sqlite'
```

同时启动 Vite 与本地 Node API，或使用已构建的 `dist` 由 Node服务提供。

## 旧版 Vercel + Supabase

旧版仅作为迁移期回退，需要以下 Vercel服务端变量：

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `APP_USER_ID`
- `ADMIN_PASSWORD`
- `ADMIN_SESSION_SECRET`
- `DEEPSEEK_API_KEY`
- `DEEPSEEK_MODEL`

前端还需要旧版 `VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY` 和 `VITE_MY_USER_ID`。

旧版与 ECS版数据不会自动同步，不应同时进行管理操作。
