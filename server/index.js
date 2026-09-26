import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import express from 'express'
import multer from 'multer'
import { fileURLToPath } from 'node:url'
import { createDatabase } from './database.js'
import { requireAdmin } from '../api/_lib/auth.js'
import sessionHandler from '../api/session.js'
import quickEntryHandler from '../api/parse-quick-entry.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const uploadDir = path.resolve(process.env.UPLOAD_DIR || path.join(rootDir, 'data', 'uploads'))
fs.mkdirSync(uploadDir, { recursive: true })

const db = createDatabase()
const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 'loopback')
app.use(express.json({ limit: '10mb' }))

function noStore(_req, res, next) {
  res.setHeader('Cache-Control', 'no-store')
  next()
}

function requireConfiguredSecret() {
  if (!process.env.ADMIN_PASSWORD || !process.env.ADMIN_SESSION_SECRET) {
    throw new Error('ADMIN_PASSWORD或ADMIN_SESSION_SECRET尚未配置')
  }
}

function extensionFor(file) {
  const byMime = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
    'image/gif': 'gif', 'image/avif': 'avif',
  }
  return byMime[file.mimetype]
}

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (_req, file, callback) => callback(null, `${Date.now()}_${crypto.randomUUID()}.${extensionFor(file) || 'bin'}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => callback(extensionFor(file) ? null : new Error('仅支持JPG、PNG、WebP、GIF或AVIF图片'), Boolean(extensionFor(file))),
})

app.get('/api/health', (_req, res) => res.json({ ok: true }))
app.all('/api/session', noStore, (req, res) => {
  requireConfiguredSecret()
  return sessionHandler(req, res)
})
app.post('/api/parse-quick-entry', noStore, (req, res) => quickEntryHandler(req, res))

app.get('/api/data', (_req, res) => {
  res.setHeader('Cache-Control', 'private, no-cache')
  res.json(db.getData())
})

app.post('/api/admin', noStore, (req, res) => {
  requireConfiguredSecret()
  if (!requireAdmin(req, res)) return
  const action = req.body?.action
  const payload = req.body?.payload || {}
  try {
    let data
    if (action === 'createEvent') data = db.createEvent(payload)
    else if (action === 'updateEvent') data = db.updateEvent(payload.id, payload.updates || {})
    else if (action === 'deleteEvent') data = db.deleteEvent(payload.id)
    else if (action === 'importData') data = db.importBackup(payload.backup)
    else throw new Error('未知管理操作')
    res.json({ data })
  } catch (error) {
    res.status(400).json({ error: error.message || '操作失败' })
  }
})

app.post('/api/images', noStore, (req, res, next) => {
  requireConfiguredSecret()
  if (!requireAdmin(req, res)) return
  upload.single('image')(req, res, next)
}, (req, res) => {
  if (!req.file) return res.status(400).json({ error: '请选择图片' })
  res.json({ url: `/uploads/${req.file.filename}` })
})

app.delete('/api/images', noStore, (req, res) => {
  requireConfiguredSecret()
  if (!requireAdmin(req, res)) return
  const pathname = String(req.body?.url || '')
  const filename = path.basename(pathname)
  if (!filename || pathname !== `/uploads/${filename}`) return res.status(400).json({ error: '图片路径无效' })
  const target = path.resolve(uploadDir, filename)
  if (path.dirname(target) !== uploadDir) return res.status(400).json({ error: '图片路径无效' })
  try {
    fs.rmSync(target, { force: true })
    res.json({ ok: true })
  } catch (error) {
    res.status(400).json({ error: error.message || '删除图片失败' })
  }
})

app.use('/uploads', express.static(uploadDir, { maxAge: '7d', immutable: false }))

const distDir = path.join(rootDir, 'dist')
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { index: false }))
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api/') && !req.path.startsWith('/uploads/') && req.accepts('html')) {
      return res.sendFile(path.join(distDir, 'index.html'))
    }
    next()
  })
}

app.use('/api', (_req, res) => res.status(404).json({ error: 'API不存在' }))
app.use('/uploads', (_req, res) => res.status(404).end())

app.use((error, _req, res, _next) => {
  console.error('[recordtrack-api]', error)
  const status = error instanceof multer.MulterError ? 400 : 500
  res.status(status).json({ error: error.message || '服务器内部错误' })
})

const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 3100)
const server = app.listen(port, host, () => console.log(`RecordTrack API listening on http://${host}:${port}`))

let shuttingDown = false
function shutdown() {
  if (shuttingDown) return
  shuttingDown = true
  const finish = () => {
    db.close()
    process.exit(0)
  }
  server.close(finish)
  server.closeIdleConnections?.()
  setTimeout(() => {
    server.closeAllConnections?.()
    finish()
  }, 5000).unref()
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
