const TIME_PATTERN = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/

function pad(value) {
  return String(value).padStart(2, '0')
}

function addDays(dateValue, days) {
  const match = String(dateValue || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return dateValue
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days))
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

function shiftTime(value, hours = 1) {
  const match = String(value || '').match(TIME_PATTERN)
  if (!match) return { time: value || null, dayOffset: 0 }
  const totalSeconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] || 0) + hours * 3600
  const dayOffset = Math.floor(totalSeconds / 86400)
  const normalized = ((totalSeconds % 86400) + 86400) % 86400
  const hour = Math.floor(normalized / 3600)
  const minute = Math.floor((normalized % 3600) / 60)
  const second = normalized % 60
  return { time: `${pad(hour)}:${pad(minute)}:${pad(second)}`, dayOffset }
}

export function normalizeScheduleRange(event, hours = 0) {
  const sourceStart = shiftTime(event.start_time, 0).time
  const sourceEnd = shiftTime(event.end_time, 0).time
  let sourceEndDate = event.end_date || event.start_date
  if (sourceEndDate === event.start_date && sourceStart && sourceEnd && sourceEnd < sourceStart) {
    sourceEndDate = addDays(sourceEndDate, 1)
  }
  const start = shiftTime(event.start_time, hours)
  const end = shiftTime(event.end_time, hours)
  const startDate = addDays(event.start_date, start.dayOffset)
  const endDate = addDays(sourceEndDate, end.time ? end.dayOffset : start.dayOffset)

  return {
    ...event,
    start_date: startDate,
    end_date: endDate,
    start_time: start.time,
    end_time: end.time,
  }
}

export function convertThaiRangeToChina(event) {
  return normalizeScheduleRange(event, 1)
}

export function formatTimeRange(event) {
  const start = event.start_time?.slice(0, 5)
  const end = event.end_time?.slice(0, 5)
  if (!start) return ''
  return end ? `${start}–${end}` : start
}

export function hasExplicitNonThaiTimezone(text) {
  return /北京时间|中国时间|中时|UTC\s*\+?8|GMT\s*\+?8|日本时间|韩国时间|新加坡时间|马来西亚时间|JST|KST|SGT|MYT/i.test(String(text || ''))
}
