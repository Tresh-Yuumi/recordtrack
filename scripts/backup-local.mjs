import 'dotenv/config'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createDatabase } from '../server/database.js'

const backupRoot = path.resolve(process.env.BACKUP_DIR || './backups')
const uploadDir = path.resolve(process.env.UPLOAD_DIR || './data/uploads')
const stamp = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').replace('Z', '')
const targetDir = path.join(backupRoot, stamp)
await fs.mkdir(targetDir, { recursive: true })

const db = createDatabase()
try {
  await db.raw.backup(path.join(targetDir, 'recordtrack.sqlite'))
} finally {
  db.close()
}

try {
  await fs.cp(uploadDir, path.join(targetDir, 'uploads'), { recursive: true, force: false })
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}

console.log(`备份完成：${targetDir}`)
