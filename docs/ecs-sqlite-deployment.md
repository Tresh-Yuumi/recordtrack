# RecordTrack ECS + SQLite 部署

本方案与现有 Vercel + Supabase 并行。默认构建仍使用 Supabase；只有设置
`VITE_DATA_BACKEND=sqlite` 的构建才使用 ECS API。

## 1. 本地构建

在 Windows PowerShell 中执行：

```powershell
$env:VITE_DATA_BACKEND='sqlite'
npm.cmd ci
npm.cmd test
npm.cmd run build
```

部署时上传整个项目（无需上传 `node_modules`），以及刚生成的 `dist` 目录。

## 2. ECS目录

```bash
mkdir -p /opt/recordtrack/app /opt/recordtrack/data /opt/recordtrack/uploads /opt/recordtrack/backups
mkdir -p /var/www/recordtrack
```

将项目服务端文件放在 `/opt/recordtrack/app`，将 `dist` 内的文件放在
`/var/www/recordtrack`。在服务端安装生产依赖：

```bash
cd /opt/recordtrack/app
npm ci --omit=dev
```

## 3. 环境变量

复制 `.env.ecs.example` 为 `/opt/recordtrack/app/.env`，填写实际域名、管理密码、
会话密钥和 DeepSeek 密钥，然后执行：

```bash
chmod 600 /opt/recordtrack/app/.env
npm run db:init
```

## 4. 导入数据与图片

上传最新 JSON 备份后执行：

```bash
npm run import:backup -- /path/to/record-track-backup.json --download-images
```

图片下载失败时会保留原 Supabase 地址并打印提示，不会导致整批导入失败。

## 5. 启动

```bash
pm2 start ecosystem.config.cjs
curl http://127.0.0.1:3100/api/health
pm2 save
```

API必须只显示为 `127.0.0.1:3100`：

```bash
ss -lntp "sport = :3100"
```

## 6. Nginx

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name record.example.com;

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

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

执行 `nginx -t` 成功后，只使用 `systemctl reload nginx` 平滑加载配置。

## 7. 备份

```bash
cd /opt/recordtrack/app
npm run backup:local
```

每次备份生成独立时间目录，包含 SQLite 一致性备份和图片目录；脚本不会自动删除旧备份。
