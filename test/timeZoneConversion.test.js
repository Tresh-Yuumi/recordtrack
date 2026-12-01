import test from 'node:test'
import assert from 'node:assert/strict'
import { convertThaiRangeToChina, hasExplicitNonThaiTimezone, normalizeScheduleRange } from '../src/lib/timeZoneConversion.js'
import { parseQuickEntry } from '../src/lib/quickEntryParser.js'

test('converts Thai time to China time by adding one hour', () => {
  assert.deepEqual(convertThaiRangeToChina({
    start_date: '2026-09-10', end_date: '2026-09-10',
    start_time: '18:30:00', end_time: '19:30:00',
  }), {
    start_date: '2026-09-10', end_date: '2026-09-10',
    start_time: '19:30:00', end_time: '20:30:00',
  })
})

test('moves the date forward when conversion crosses midnight', () => {
  const result = convertThaiRangeToChina({
    start_date: '2026-09-30', end_date: '2026-09-30',
    start_time: '23:30:00', end_time: '23:59:00',
  })
  assert.equal(result.start_date, '2026-10-01')
  assert.equal(result.end_date, '2026-10-01')
  assert.equal(result.start_time, '00:30:00')
  assert.equal(result.end_time, '00:59:00')
})

test('detects explicitly marked non-Thai timezones', () => {
  assert.equal(hasExplicitNonThaiTimezone('20:00 北京时间直播'), true)
  assert.equal(hasExplicitNonThaiTimezone('19:00 Thailand time'), false)
})

test('a default one-hour activity at 23:30 Thai time ends on the next Beijing date', () => {
  const [event] = parseQuickEntry('2026-09-30 23:30 品牌直播')
  const result = convertThaiRangeToChina(event)
  assert.equal(result.start_date, '2026-10-01')
  assert.equal(result.end_date, '2026-10-01')
  assert.equal(result.start_time, '00:30:00')
  assert.equal(result.end_time, '01:30:00')
})

test('an earlier end clock rolls over only when the selected dates are the same', () => {
  const event = {
    start_date: '2026-12-31', end_date: '2026-12-31',
    start_time: '23:30', end_time: '00:30',
  }
  assert.equal(normalizeScheduleRange(event).end_date, '2027-01-01')
  assert.equal(normalizeScheduleRange({ ...event, end_date: '2027-01-02' }).end_date, '2027-01-02')
})
