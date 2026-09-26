import 'dotenv/config'
import { createDatabase } from '../server/database.js'

const db = createDatabase()
console.log(`SQLite数据库已初始化：${db.path}`)
db.close()
