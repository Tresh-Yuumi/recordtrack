<template>
  <div class="list-view" :class="{ 'list-view-compact': compact, 'list-image': imageOnly }">
    <header v-if="imageOnly" class="list-image-heading">
      <h2>{{ monthLabel }}</h2>
      <span>北京时间</span>
    </header>
    <h2 v-else-if="compact" class="compact-month" aria-live="polite">{{ monthLabel }}</h2>
    <div v-else class="month-toolbar" aria-label="列表月份切换">
      <button type="button" @click="changeMonth(-1)">‹ 上月</button>
      <strong aria-live="polite" aria-atomic="true">{{ monthLabel }}</strong>
      <button type="button" @click="changeMonth(1)">下月 ›</button>
      <button type="button" @click="selectedMonth = getCurrentMonth()">回到本月</button>
      <button type="button" class="export-button" :disabled="exporting || !exportAvailable" :aria-busy="exporting" @click="downloadList">
        {{ exporting ? '生成中…' : '导出图片' }}
      </button>
    </div>
    <div v-if="monthEvents.length === 0" class="empty-hint">
      <n-text depth="3">本月暂无符合条件的行程</n-text>
    </div>

    <div v-else ref="rows" class="event-rows" :tabindex="compact ? 0 : undefined" :aria-label="compact ? '滚动查看本月行程' : undefined">
      <!-- 每条行程卡片 -->
      <button
        v-for="event in monthEvents"
        :key="event.id"
        type="button"
        class="event-card"
        @click="emit('eventClick', { extendedProps: event })"
      >
        <span class="card-date">
          <span class="date-day" :class="{ 'date-range-wide': isCrossMonth(event) }">{{ formatDateRange(event) }}</span>
          <span class="date-week">{{ formatWeekday(event.start_date) }}</span>
        </span>
        <span class="card-artists">
          <ParticipantMark :artists="getEventArtists(event)" />
        </span>
        <span class="card-title">{{ event.title }}</span>
        <span class="card-time">{{ formatTime(event) }}</span>
      </button>
    </div>
    <Teleport v-if="exportSnapshot" to="body">
      <div class="list-export-frame" aria-hidden="true" inert>
        <div ref="exportElement">
          <EventListView image-only :month="exportSnapshot.month" :events="exportSnapshot.events" :artists="exportSnapshot.artists" />
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { NText } from 'naive-ui'
import { eventOverlapsMonth, getInclusiveEndDate } from '../lib/dateRange.js'
import ParticipantMark from './ParticipantMark.vue'

const props = defineProps({
  events: { type: Array, default: () => [] },
  artists: { type: Array, default: () => [] },
  month: { type: String, default: '' },
  focusDate: { type: String, default: '' },
  compact: Boolean,
  imageOnly: Boolean,
  exportEvents: { type: Array, default: undefined },
})
const emit = defineEmits(['eventClick', 'downloadError'])
const exporting = ref(false)
const exportSnapshot = ref(null)
const exportElement = ref(null)

const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function getCurrentMonth() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}
const selectedMonth = ref(getCurrentMonth())
const visibleMonth = computed(() => props.month || selectedMonth.value)
const rows = ref(null)
const monthLabel = computed(() => {
  const [year, month] = visibleMonth.value.split('-')
  return `${year}年${Number(month)}月`
})
const monthEvents = computed(() => props.events
  .filter((event) => eventOverlapsMonth(event, visibleMonth.value))
  .sort((a, b) => `${a.start_date}${a.start_time || ''}`.localeCompare(`${b.start_date}${b.start_time || ''}`)))
const allExportEvents = computed(() => (props.exportEvents ?? props.events)
  .filter((event) => eventOverlapsMonth(event, visibleMonth.value)))
const exportAvailable = computed(() => allExportEvents.value.length > 0)

async function renderListPng(month, events) {
  exportSnapshot.value = { month, events, artists: props.artists }
  try {
    await nextTick()
    const element = exportElement.value
    await document.fonts?.ready
    await Promise.allSettled([...element.querySelectorAll('img')].map((image) => image.decode()))
    const { domToBlob } = await import('modern-screenshot')
    const width = element.offsetWidth
    const height = element.offsetHeight
    const blob = await domToBlob(element, {
      width, height,
      scale: Math.min(2, 14000 / height),
      backgroundColor: '#ffffff',
      font: { preferredFormat: 'woff2' },
    })
    if (!blob) throw new Error('列表图片生成失败')
    return blob
  } finally {
    exportSnapshot.value = null
  }
}

defineExpose({ renderListPng })

async function downloadList() {
  if (exporting.value || !exportAvailable.value) return
  const month = visibleMonth.value
  exporting.value = true
  try {
    const blob = await renderListPng(month, allExportEvents.value)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.download = `recordtrack-list-${month}.png`
    link.href = url
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch {
    emit('downloadError')
  } finally {
    exporting.value = false
  }
}

watch([visibleMonth, () => props.focusDate], ([, day]) => {
  const list = rows.value
  if (!props.compact || !list) return
  if (!day) {
    list.scrollTop = 0
    return
  }
  const covering = monthEvents.value.findIndex((event) => event.start_date <= day && getInclusiveEndDate(event) >= day)
  const following = monthEvents.value.findIndex((event) => event.start_date > day)
  const row = list.children[covering >= 0 ? covering : following]
  list.scrollTop = row ? row.offsetTop : list.scrollHeight
}, { flush: 'post' })

function changeMonth(offset) {
  const [year, month] = selectedMonth.value.split('-').map(Number)
  const date = new Date(year, month - 1 + offset, 1)
  selectedMonth.value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function getEventArtists(dbEvent) {
  const ids = dbEvent.artist_ids?.length
    ? dbEvent.artist_ids
    : dbEvent.artist_id ? [dbEvent.artist_id] : []
  return ids.map((id) => props.artists.find((a) => a.id === id)).filter(Boolean)
}

function formatDateRange(event) {
  const start = event.start_date
  const end = event.end_date || start
  if (!start) return '--'
  const startDay = String(Number(start.slice(8, 10)))
  if (start === end) return startDay
  const endDay = String(Number(end.slice(8, 10)))
  if (start.slice(0, 7) === end.slice(0, 7)) return `${startDay}–${endDay}`
  const startShort = `${Number(start.slice(5, 7))}/${startDay}`
  const endShort = `${Number(end.slice(5, 7))}/${endDay}`
  return start.slice(0, 4) === end.slice(0, 4) ? `${startShort}–${endShort}` : `${start.slice(0, 4)}/${startShort}–${end.slice(0, 4)}/${endShort}`
}

function isCrossMonth(event) {
  return Boolean(event.end_date && event.start_date?.slice(0, 7) !== event.end_date.slice(0, 7))
}

function formatWeekday(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr + 'T00:00')
  return weekDays[d.getDay()]
}

function formatTime(event) {
  if (event.is_all_day) return '全天'
  const s = (event.start_time || '').slice(0, 5).replace(/:00$/, '')
  const e = (event.end_time || '').slice(0, 5).replace(/:00$/, '')
  if (!s && !e) return '--'
  if (!e || s === e) return s
  return `${s}-${e}`
}
</script>

<style scoped>
.list-view {
  padding: 8px 0;
}

.empty-hint {
  text-align: center;
  padding: 40px 0;
}

.month-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid #e5e5e5;
  margin-bottom: 4px;
}
.month-toolbar strong { font-size: 14px; color: #262626; white-space: nowrap; }
.month-toolbar button {
  min-height: 44px;
  padding: 0 10px;
  border: 1px solid #d4d4d4;
  border-radius: 6px;
  background: #fff;
  color: #262626;
  font: inherit;
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;
}
.month-toolbar button:hover { background: #f5f5f5; }
.month-toolbar button:active { background: #e5e5e5; }
.month-toolbar button:focus-visible { outline: 2px solid #262626; outline-offset: 2px; }

.event-card {
  display: grid;
  grid-template-columns: 72px 34px minmax(0, 1fr) max-content;
  align-items: center;
  width: 100%;
  border: 0;
  background: transparent;
  font: inherit;
  text-align: left;
  gap: 12px;
  padding: 10px 8px;
  border-radius: 0;
  cursor: pointer;
  transition: background 0.15s;
  border-bottom: 1px solid var(--rt-line);
}
.event-card:focus-visible {
  outline: 2px solid #262626;
  outline-offset: -2px;
}
.event-card:hover {
  background: var(--rt-paper);
}
.event-card:last-child {
  border-bottom: none;
}

.card-date {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 64px;
  line-height: 1.2;
}
.date-day {
  font-size: 18px;
  font-weight: 700;
  color: var(--rt-accent);
}
.date-day.date-range-wide { font-size: 12px; letter-spacing: -.03em; }
.date-week {
  font-size: 11px;
  color: #737373;
}

.card-artists {
  display: grid;
  place-items: center;
  --participant-size: 28px;
}

.card-title {
  min-width: 0;
  font-size: 14px;
  color: #262626;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card-time {
  font-size: 12px;
  color: #737373;
  white-space: nowrap;
  min-width: 60px;
  text-align: right;
}

.list-view-compact { position: absolute; inset: 0; display: flex; flex-direction: column; padding: 12px; min-height: 0; }
.compact-month { margin: 0; padding: 4px 3px 10px; color: var(--rt-accent); font-size: 17px; border-bottom: 1px solid var(--rt-line); }
.list-view-compact .event-rows { position: relative; min-height: 0; flex: 1; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
.list-view-compact .event-card { grid-template-columns: 36px 28px minmax(0, 1fr) max-content; min-height: 48px; gap: 6px; padding: 4px 3px; }
.list-view-compact .card-date { min-width: 0; }
.list-view-compact .date-day { max-width: 100%; overflow-wrap: anywhere; text-align: center; font-size: 15px; font-variant-numeric: tabular-nums; }
.list-view-compact .date-range-wide { font-size: 12px; }
.list-view-compact .card-artists { --participant-size: 24px; }
.list-view-compact .card-title { font-size: 13px; }
.list-view-compact .card-time { min-width: 0; font-size: 11px; font-variant-numeric: tabular-nums; }

@media (max-width: 600px) {
  .list-view { padding: 0; }
  .month-toolbar { gap: 6px; padding-bottom: 4px; margin-bottom: 0; }
  .month-toolbar button { padding-inline: 7px; }
  .event-card {
    grid-template-columns: 36px 28px minmax(0, 1fr) max-content;
    min-height: 48px;
    gap: 6px;
    padding: 4px 3px;
    border-radius: 0;
  }
  .card-date { min-width: 0; }
  .date-day { font-size: 15px; font-variant-numeric: tabular-nums; }
  .date-day.date-range-wide { max-width: 100%; overflow-wrap: anywhere; text-align: center; }
  .card-artists { --participant-size: 24px; }
  .card-title { font-size: 13px; }
  .card-time { min-width: 0; font-size: 11px; font-variant-numeric: tabular-nums; }
}
.month-toolbar .export-button { background: var(--rt-ink); color: white; border-color: var(--rt-ink); }
.month-toolbar .export-button:hover:not(:disabled) { background: var(--rt-accent); }
.month-toolbar .export-button:disabled { opacity: .6; cursor: default; }
.list-export-frame { position: fixed; top: 0; left: -10000px; width: 441px; pointer-events: none; }
.list-image { padding: 10px; border: 1px solid var(--rt-line); border-radius: 9px; background: white; }
.list-image-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding: 5px 0 10px; border-bottom: 1px solid var(--rt-line); }
.list-image-heading h2 { margin: 0; font-size: 16px; }
.list-image-heading span { color: var(--rt-muted); font-size: 10px; font-weight: 500; white-space: nowrap; }
.list-image .event-card { grid-template-columns: 40px 28px minmax(0, 1fr) max-content; gap: 8px; min-height: 53px; padding: 6px 3px; }
.list-image .card-date { min-width: 0; text-align: center; }
.list-image .date-day { font-size: 16px; overflow-wrap: anywhere; }
.list-image .date-range-wide { font-size: 12px; }
.list-image .card-artists { --participant-size: 26px; }
.list-image .card-title { font-size: 14px; white-space: normal; overflow-wrap: anywhere; }
.list-image .card-time { min-width: 0; font-size: 12px; }
</style>
