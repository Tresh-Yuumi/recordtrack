import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createDatabase } from '../server/database.js'

function temporaryDatabase() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recordtrack-db-'))
  return { dir, db: createDatabase(path.join(dir, 'test.sqlite')) }
}

test('SQLite备份导入后保留艺人、数组和跨日期字段', (t) => {
  const { dir, db } = temporaryDatabase()
  t.after(() => {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  db.importBackup({
    artists: [{ id: 'artist-1', name: 'Perth', emoji: '🖤', color: '#000' }],
    events: [{
      id: 'event-1', artist_ids: ['artist-1'], artist_id: 'artist-1', title: '测试活动',
      type: '节目/综艺', category: '线下', is_all_day: true,
      start_date: '2026-09-05', end_date: '2026-09-06', hashtags: ['TestTag'],
      image_urls: ['/uploads/example.jpg'],
    }],
  })
  const data = db.getData()
  assert.equal(data.artists.length, 1)
  assert.equal(data.events.length, 1)
  assert.deepEqual(data.events[0].artist_ids, ['artist-1'])
  assert.deepEqual(data.events[0].hashtags, ['TestTag'])
  assert.equal(data.events[0].is_all_day, true)
  assert.equal(data.events[0].end_date, '2026-09-06')
})

test('SQLite支持新增、修改和删除同一天的多条行程', (t) => {
  const { dir, db } = temporaryDatabase()
  t.after(() => {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  const first = db.createEvent({ title: '活动一', calendar_title: ' 短标题 ', start_date: '2026-10-01', end_date: '2026-10-01' })
  const second = db.createEvent({ title: '活动二', start_date: '2026-10-01', end_date: '2026-10-01' })
  assert.equal(db.listEvents().length, 2)
  assert.equal(first.calendar_title, '短标题')
  const { calendar_title, ...oldBackupEvent } = first
  db.importBackup({ artists: [], events: [oldBackupEvent] })
  assert.equal(db.listEvents().find((event) => event.id === first.id).calendar_title, calendar_title)
  assert.equal(db.updateEvent(first.id, { calendar_title: null }).calendar_title, null)
  assert.equal(db.updateEvent(second.id, { location: '上海' }).location, '上海')
  db.deleteEvent(first.id)
  assert.deepEqual(db.listEvents().map((event) => event.id), [second.id])
})
