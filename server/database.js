import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import Database from 'better-sqlite3'

const ARRAY_FIELDS = ['artist_ids', 'hashtags', 'image_urls']
const EVENT_FIELDS = [
  'artist_ids', 'artist_id', 'title', 'calendar_title', 'type', 'category', 'is_all_day',
  'start_date', 'end_date', 'start_time', 'end_time', 'location', 'notes',
  'hashtags', 'image_urls', 'card_image_url',
]

function jsonArray(value) {
  if (Array.isArray(value)) return value
  try {
    const parsed = JSON.parse(value || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function normalizeHashtags(value) {
  return [...new Set(jsonArray(value)
    .map((tag) => String(tag).trim().replace(/^#+/, '').replace(/[^\p{L}\p{M}\p{N}_]/gu, ''))
    .filter(Boolean))].slice(0, 10)
}

function normalizeEvent(source = {}, { partial = false } = {}) {
  const event = {}
  for (const field of EVENT_FIELDS) {
    if (source[field] === undefined && partial) continue
    if (ARRAY_FIELDS.includes(field)) event[field] = field === 'hashtags'
      ? normalizeHashtags(source[field])
      : jsonArray(source[field]).map(String).filter(Boolean)
    else if (field === 'is_all_day') event[field] = source[field] ? 1 : 0
    else if (field === 'calendar_title') event[field] = String(source[field] ?? '').trim() || null
    else event[field] = source[field] ?? null
  }
  if (!partial) {
    event.title = String(event.title || '').trim()
    event.start_date = String(event.start_date || '').trim()
    event.end_date = String(event.end_date || event.start_date).trim()
    event.location = String(event.location || '')
    event.notes = String(event.notes || '')
    event.type = String(event.type || '')
    event.category = String(event.category || '')
    if (!event.title) throw new Error('行程标题不能为空')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(event.start_date)) throw new Error('开始日期无效')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(event.end_date)) throw new Error('结束日期无效')
    if (event.end_date < event.start_date) throw new Error('结束日期不能早于开始日期')
  }
  return event
}

function serializeEvent(event) {
  const result = { ...event }
  for (const field of ARRAY_FIELDS) result[field] = JSON.stringify(result[field] || [])
  return result
}

function deserializeEvent(row) {
  if (!row) return row
  const result = { ...row, is_all_day: Boolean(row.is_all_day) }
  for (const field of ARRAY_FIELDS) result[field] = jsonArray(result[field])
  return result
}

function deserializeArtist(row) {
  return row ? { ...row } : row
}

export function createDatabase(databasePath = process.env.DATABASE_PATH || './data/recordtrack.sqlite') {
  const resolvedPath = path.resolve(databasePath)
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true })
  const db = new Database(resolvedPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('busy_timeout = 5000')
  db.exec(`
    CREATE TABLE IF NOT EXISTS artists (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      emoji TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#999',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT '',
      artist_ids TEXT NOT NULL DEFAULT '[]',
      artist_id TEXT,
      title TEXT NOT NULL,
      calendar_title TEXT,
      type TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT '',
      is_all_day INTEGER NOT NULL DEFAULT 0,
      start_date TEXT NOT NULL,
      end_date TEXT,
      start_time TEXT,
      end_time TEXT,
      location TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      hashtags TEXT NOT NULL DEFAULT '[]',
      image_urls TEXT NOT NULL DEFAULT '[]',
      card_image_url TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_artists_name ON artists(name);
    CREATE INDEX IF NOT EXISTS idx_events_start_date ON events(start_date);
  `)
  db.transaction(() => {
    if (!db.pragma('table_info(events)').some((column) => column.name === 'calendar_title')) {
      db.exec('ALTER TABLE events ADD COLUMN calendar_title TEXT')
    }
  }).immediate()

  const listArtistsStmt = db.prepare('SELECT * FROM artists ORDER BY name COLLATE NOCASE')
  const listEventsStmt = db.prepare('SELECT * FROM events ORDER BY start_date, start_time IS NOT NULL, start_time')
  const getEventStmt = db.prepare('SELECT * FROM events WHERE id = ?')
  const deleteEventStmt = db.prepare('DELETE FROM events WHERE id = ?')

  const insertEventStmt = db.prepare(`
    INSERT INTO events (
      id, user_id, artist_ids, artist_id, title, calendar_title, type, category, is_all_day,
      start_date, end_date, start_time, end_time, location, notes, hashtags,
      image_urls, card_image_url, created_at
    ) VALUES (
      @id, @user_id, @artist_ids, @artist_id, @title, @calendar_title, @type, @category, @is_all_day,
      @start_date, @end_date, @start_time, @end_time, @location, @notes, @hashtags,
      @image_urls, @card_image_url, @created_at
    )
  `)

  const upsertArtistStmt = db.prepare(`
    INSERT INTO artists (id, user_id, name, emoji, color, created_at)
    VALUES (@id, @user_id, @name, @emoji, @color, @created_at)
    ON CONFLICT(id) DO UPDATE SET
      user_id=excluded.user_id, name=excluded.name, emoji=excluded.emoji,
      color=excluded.color, created_at=excluded.created_at
  `)

  const upsertEventStmt = db.prepare(`
    INSERT INTO events (
      id, user_id, artist_ids, artist_id, title, calendar_title, type, category, is_all_day,
      start_date, end_date, start_time, end_time, location, notes, hashtags,
      image_urls, card_image_url, created_at
    ) VALUES (
      @id, @user_id, @artist_ids, @artist_id, @title, @calendar_title, @type, @category, @is_all_day,
      @start_date, @end_date, @start_time, @end_time, @location, @notes, @hashtags,
      @image_urls, @card_image_url, @created_at
    )
    ON CONFLICT(id) DO UPDATE SET
      user_id=excluded.user_id, artist_ids=excluded.artist_ids, artist_id=excluded.artist_id,
      title=excluded.title, calendar_title=excluded.calendar_title, type=excluded.type, category=excluded.category,
      is_all_day=excluded.is_all_day, start_date=excluded.start_date,
      end_date=excluded.end_date, start_time=excluded.start_time, end_time=excluded.end_time,
      location=excluded.location, notes=excluded.notes, hashtags=excluded.hashtags,
      image_urls=excluded.image_urls, card_image_url=excluded.card_image_url,
      created_at=excluded.created_at
  `)

  function eventRow(source, existing = {}) {
    const normalized = normalizeEvent({ ...existing, ...source })
    return serializeEvent({
      id: source.id || existing.id || crypto.randomUUID(),
      user_id: source.user_id || existing.user_id || '',
      created_at: source.created_at || existing.created_at || new Date().toISOString(),
      ...normalized,
    })
  }

  const api = {
    raw: db,
    path: resolvedPath,
    listArtists: () => listArtistsStmt.all().map(deserializeArtist),
    listEvents: () => listEventsStmt.all().map(deserializeEvent),
    getData: () => ({ artists: api.listArtists(), events: api.listEvents(), updatedAt: new Date().toISOString() }),
    createEvent(source) {
      const row = eventRow(source)
      insertEventStmt.run(row)
      return deserializeEvent(getEventStmt.get(row.id))
    },
    updateEvent(id, updates) {
      const existing = getEventStmt.get(id)
      if (!existing) throw new Error('行程不存在')
      const parsed = deserializeEvent(existing)
      const row = eventRow({ ...normalizeEvent(updates, { partial: true }), id }, parsed)
      upsertEventStmt.run(row)
      return deserializeEvent(getEventStmt.get(id))
    },
    deleteEvent(id) {
      if (!deleteEventStmt.run(id).changes) throw new Error('行程不存在')
      return { ok: true }
    },
    importBackup(backup) {
      if (!Array.isArray(backup?.artists) || !Array.isArray(backup?.events)) throw new Error('备份文件格式无效')
      const importAll = db.transaction(() => {
        for (const artist of backup.artists) {
          upsertArtistStmt.run({
            id: artist.id || crypto.randomUUID(),
            user_id: artist.user_id || '',
            name: String(artist.name || '').trim(),
            emoji: artist.emoji || '',
            color: artist.color || '#999',
            created_at: artist.created_at || new Date().toISOString(),
          })
        }
        for (const event of backup.events) {
          const calendarTitle = event.calendar_title === undefined && event.id
            ? getEventStmt.get(event.id)?.calendar_title
            : event.calendar_title
          upsertEventStmt.run(eventRow({ ...event, calendar_title: calendarTitle }))
        }
      })
      importAll()
      return { artistCount: backup.artists.length, eventCount: backup.events.length }
    },
    close: () => db.close(),
  }
  return api
}

export { normalizeEvent }
