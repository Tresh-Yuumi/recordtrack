# RecordTrack ECS + SQLite 部署与维护

> **当前定位**：ECS + SQLite 是主要运行架构。
>
> **入口地址**：使用 ECS 上配置的正式域名；仓库不保存具体域名。
>
> Vercel + Supabase 仅作为迁移期回退，两套数据不会自动同步。

## 1. 架构

```text
浏览器 → HTTPS/Nginx
             ├─ /            → /var/www/recordtrack
             ├─ /uploads/*   → /opt/recordtrack/uploads
             └─ /api/*       → 127.0.0.1:3100
                                      └─ SQLite
```

## 2. 本地构建

```powershell
npm.cmd ci
npm.cmd test
$env:VITE_DATA_BACKEND='sqlite'
npm.cmd run build
```

将 `dist` 作为前端部署包。服务端部署包至少包含：

- `package.json`、`package-lock.json`
- `ecosystem.config.cjs`
- `server/`
- `scripts/`
- `api/_lib/auth.js`
- `api/session.js`
- `api/parse-quick-entry.js`

## 3. ECS目录

```bash
mkdir -p /opt/recordtrack/app
mkdir -p /opt/recordtrack/data
mkdir -p /opt/recordtrack/uploads
mkdir -p /opt/recordtrack/backups
mkdir -p /var/www/recordtrack
```

| 路径 | 用途 |
| :--- | :--- |
| `/opt/recordtrack/app` | Node.js程序 |
| `/opt/recordtrack/data` | SQLite数据库 |
| `/opt/recordtrack/uploads` | 活动及卡片图片 |
| `/opt/recordtrack/backups` | SQLite及图片备份 |
| `/var/www/recordtrack` | Vue构建产物 |

## 4. 生产依赖与环境变量

```bash
cd /opt/recordtrack/app
npm ci --omit=dev
cp .env.ecs.example .env
chmod 600 .env
```

编辑 `.env`，填写管理密码、随机会话密钥和 DeepSeek密钥。真实域名及密钥不写入仓库。

初始化数据库：

```bash
npm run db:init
```

## 5. 导入数据与图片

```bash
npm run import:backup -- /path/to/record-track-backup.json --download-images
```

图片下载失败时保留原地址并输出提示，不会中断整批行程导入。迁移完成后应检查是否仍存在外部图片地址。

## 6. 启动与健康检查

```bash
pm2 start ecosystem.config.cjs
curl http://127.0.0.1:3100/api/health
ss -lntp "sport = :3100"
pm2 save
```

API必须只监听 `127.0.0.1:3100`，不可监听 `0.0.0.0:3100`。

## 7. Nginx模板

将 `<PRIMARY_DOMAIN>` 替换为服务器实际域名；不要把真实域名提交回仓库。

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name <PRIMARY_DOMAIN>;

    root /var/www/recordtrack;
    index index.html;
    client_max_body_size 10m;

    location /api/ {
        proxy_pass http://127.0.0.1:3100;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 5s;
        proxy_read_timeout 30s;
    }

    location /uploads/ {
        alias /opt/recordtrack/uploads/;
        expires 7d;
        add_header Cache-Control "public";
    }

    location /assets/ {
        try_files $uri =404;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    location = /sw.js {
        try_files $uri =404;
        add_header Cache-Control "no-cache, no-store, must-revalidate";
    }

    location = /index.html {
        add_header Cache-Control "no-cache, no-store, must-revalidate";
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

每次修改先执行 `nginx -t`，成功后仅使用 `systemctl reload nginx` 平滑加载。

## 8. 备份

```bash
cd /opt/recordtrack/app
npm run backup:local
```

每次备份生成独立时间目录，包含 SQLite一致性备份和图片目录。脚本不会自动删除旧备份。

建议：

- 保留服务器内多份历史备份；
- 定期下载一份到本地；
- 定期创建 ECS云盘快照；
- 不要在运行中直接复制 SQLite主文件代替一致性备份。

## 9. 常用检查

```bash
pm2 status
pm2 logs recordtrack-api --lines 100 --nostream
curl http://127.0.0.1:3100/api/health
free -h
df -h /
nginx -t
```

## 10. 回退原则

- Vercel + Supabase旧版本在确认稳定前继续保留。
- 旧版与 ECS版不自动同步，日常只在主版本编辑。
- 出现问题时可停止 `recordtrack-api` 并停用其独立 Nginx站点；不要操作其他 PM2进程。
