import 'dotenv/config'
import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { createDatabase } from '../server/database.js'

const args = process.argv.slice(2)
const downloadImages = args.includes('--download-images')
const backupArg = args.find((arg) => !arg.startsWith('--'))
if (!backupArg) {
  console.error('用法：npm run import:backup -- <备份JSON路径> [--download-images]')
  process.exit(1)
}

const backupPath = path.resolve(backupArg)
const uploadDir = path.resolve(process.env.UPLOAD_DIR || './data/uploads')
await fs.mkdir(uploadDir, { recursive: true })

const backup = JSON.parse(await fs.readFile(backupPath, 'utf8'))
if (!Array.isArray(backup.artists) || !Array.isArray(backup.events)) throw new Error('备份文件缺少artists或events数组')

const imageCache = new Map()
let downloaded = 0
let downloadFailed = 0

async function localizeImage(url) {
  if (!downloadImages || !/^https?:\/\//i.test(String(url || ''))) return url
  if (imageCache.has(url)) return imageCache.get(url)
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 15000)
    const response = await fetch(url, { signal: controller.signal })
    clearTimeout(timeoutId)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.length > 10 * 1024 * 1024) throw new Error('图片超过10MB')
    const contentType = response.headers.get('content-type') || ''
    const extension = contentType.includes('png') ? 'png'
      : contentType.includes('webp') ? 'webp'
        : contentType.includes('gif') ? 'gif'
          : contentType.includes('avif') ? 'avif' : 'jpg'
    const filename = `migrated_${crypto.createHash('sha256').update(url).digest('hex').slice(0, 24)}.${extension}`
    await fs.writeFile(path.join(uploadDir, filename), buffer, { flag: 'wx' }).catch((error) => {
      if (error.code !== 'EEXIST') throw error
    })
    const localUrl = `/uploads/${filename}`
    imageCache.set(url, localUrl)
    downloaded += 1
    return localUrl
  } catch (error) {
    downloadFailed += 1
    console.warn(`图片下载失败，保留原地址：${url}（${error.message}）`)
    imageCache.set(url, url)
    return url
  }
}

for (const event of backup.events) {
  event.image_urls = await Promise.all((event.image_urls || []).map(localizeImage))
  if (event.card_image_url) event.card_image_url = await localizeImage(event.card_image_url)
}

const db = createDatabase()
try {
  const result = db.importBackup(backup)
  console.log(`导入完成：${result.artistCount}位艺人，${result.eventCount}条行程`)
  if (downloadImages) console.log(`图片迁移：成功${downloaded}张，失败${downloadFailed}张`)
} finally {
  db.close()
}
