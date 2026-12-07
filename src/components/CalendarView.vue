<template>
  <div ref="calendarContainer" class="calendar-container">
    <div v-show="activeView === 'dayGridMonth'" class="calendar-export-tools">
      <button type="button" class="calendar-export-button" :disabled="exporting || loading" :aria-busy="exporting" @click="downloadCalendar">
        {{ exporting ? '生成中…' : '导出日历和列表' }}
      </button>
      <div v-if="exportFiles.length" class="calendar-export-files">
        <span role="status">若未自动下载：</span>
        <a v-for="file in exportFiles" :key="file.name" :href="file.url" :download="file.name">{{ file.label }}</a>
      </div>
    </div>
    <FullCalendar ref="calendarRef" :options="calendarOptions" />
    <Teleport v-for="cell in monthCells" :key="cell.targetId" :to="cell.target">
      <div v-if="cell.events.length" class="month-events">
        <button
          v-for="event in cell.events.slice(0, eventLimit)"
          :key="event.id"
          type="button"
          class="fc-event month-event"
          :title="event.extendedProps.title"
          @click.stop="emit('eventClick', event.extendedProps)"
        >
          <span class="calendar-event-content">
            <ParticipantMark :artists="getEventArtists(event.extendedProps)" class="calendar-participants" /><span class="calendar-event-title">{{ event.title }}</span>
          </span>
        </button>
        <button
          v-if="cell.events.length > eventLimit"
          type="button"
          class="fc-more-link month-more"
          :aria-label="`${cell.date}，查看全部 ${cell.events.length} 条活动`"
          @click.stop="openDay(cell)"
        >+{{ cell.events.length - eventLimit }}</button>
      </div>
    </Teleport>
    <dialog ref="dayDialog" class="month-dialog" aria-label="当日活动">
      <form method="dialog" class="month-dialog-heading">
        <strong>{{ selectedDate }} · 全部活动</strong>
        <button>关闭</button>
      </form>
      <div class="month-dialog-events">
        <button v-for="event in selectedEvents" :key="event.id" type="button" @click="openDayEvent(event)">
          <ParticipantMark :artists="getEventArtists(event.extendedProps)" /> {{ event.extendedProps.title }}
        </button>
      </div>
    </dialog>
  </div>
</template>

<script setup>
import { ref, shallowRef, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import FullCalendar from '@fullcalendar/vue3'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'
import { getFullCalendarEndDate, getInclusiveEndDate } from '../lib/dateRange.js'
import ParticipantMark from './ParticipantMark.vue'
import { participantIcon } from '../lib/participantIcons.js'

const props = defineProps({
  events: { type: Array, default: () => [] },
  artists: { type: Array, default: () => [] },
  loading: Boolean,
  listEvents: { type: Array, required: true },
  renderListPng: { type: Function, required: true },
})
const emit = defineEmits(['dateClick', 'eventClick', 'monthChange', 'downloadError'])

const calendarRef = ref(null)
const calendarContainer = ref(null)
const exporting = ref(false)
const exportFiles = shallowRef([])
const dayDialog = ref(null)
const selectedDate = ref('')
const narrow = window.matchMedia('(max-width: 600px)')
const eventLimit = ref(narrow.matches ? 2 : 3)
const cellTargets = shallowRef([])
let nextTargetId = 0

function updateEventLimit() {
  eventLimit.value = narrow.matches ? 2 : 3
}

function mountMonthCell({ view, el }) {
  if (view.type !== 'dayGridMonth') return
  const target = el.querySelector('.fc-daygrid-day-events')
  if (!target || !el.dataset.date) return
  cellTargets.value = [...cellTargets.value, { el, target, date: el.dataset.date, targetId: nextTargetId++ }]
}

function unmountMonthCell({ el }) {
  if (cellTargets.value.some((cell) => cell.el === el)) {
    cellTargets.value = cellTargets.value.filter((cell) => cell.el !== el)
  }
}

// 根据 artist_ids 查找艺人信息（兼容旧 artist_id）
function getEventArtists(dbEvent) {
  const ids = dbEvent.artist_ids?.length
    ? dbEvent.artist_ids
    : (dbEvent.artist_id ? [dbEvent.artist_id] : [])
  return ids.map((id) => props.artists.find((a) => a.id === id)).filter(Boolean)
}

function formatEventForCalendar(dbEvent) {
  const startStr = dbEvent.is_all_day
    ? dbEvent.start_date
    : `${dbEvent.start_date}T${dbEvent.start_time || '00:00'}`
  const calendarEndDate = getFullCalendarEndDate(dbEvent)
  const endStr = dbEvent.is_all_day
    ? calendarEndDate
    : `${calendarEndDate}T${dbEvent.end_time || '23:59'}`

  return {
    id: dbEvent.id,
    title: dbEvent.calendar_title?.trim() || dbEvent.title,
    start: startStr,
    end: endStr,
    allDay: dbEvent.is_all_day,
    backgroundColor: '#737373',
    borderColor: '#525252',
    textColor: '#fff',
    extendedProps: { ...dbEvent },
  }
}

function renderEventContent(arg) {
  const content = document.createElement('div')
  content.className = 'calendar-event-content'

  const artists = getEventArtists(arg.event.extendedProps)
  const icon = participantIcon(artists)
  const mark = document.createElement(icon ? 'img' : 'span')
  mark.className = 'calendar-participants'
  if (icon) {
    mark.src = icon
    mark.alt = artists.map(artist => artist.name).join('、')
  } else {
    mark.textContent = artists.map(artist => artist.emoji || artist.name.slice(0, 1)).join('')
  }

  const title = document.createElement('span')
  title.className = 'calendar-event-title'
  title.textContent = arg.event.title

  if (artists.length) content.append(mark)
  content.append(title)
  return { domNodes: [content] }
}

const fcEvents = computed(() => props.events.map(formatEventForCalendar))
const activeView = ref('dayGridMonth')
// 月视图由日期格自行绘制，只有周、日视图需要原生事件。
const nativeEvents = computed(() => activeView.value === 'dayGridMonth' ? [] : fcEvents.value)
const orderedEvents = computed(() => [...fcEvents.value].sort((a, b) => a.start.localeCompare(b.start)))

function eventsOn(date) {
  return orderedEvents.value.filter(({ extendedProps: event }) =>
    event.start_date <= date && getInclusiveEndDate(event) >= date)
}

const monthCells = computed(() => cellTargets.value.map((cell) => ({ ...cell, events: eventsOn(cell.date) })))
const selectedEvents = computed(() => eventsOn(selectedDate.value))

const calendarPng = { width: 1698, height: 1335, scale: 2 }

function clearExportFiles() {
  exportFiles.value.forEach((file) => URL.revokeObjectURL(file.url))
  exportFiles.value = []
}

async function downloadCalendar() {
  if (exporting.value || props.loading) return
  const view = calendarRef.value?.getApi().view
  const root = calendarContainer.value?.querySelector('.fc')
  if (view?.type !== 'dayGridMonth' || !root) return

  const month = view.calendar.formatIso(view.currentStart, true).slice(0, 7)
  const listEvents = [...props.listEvents]
  const { width: pngWidth, height: pngHeight, scale } = calendarPng
  const layoutWidth = pngWidth / scale
  const frame = document.createElement('div')
  clearExportFiles()
  exporting.value = true
  try {
    const calendar = root.cloneNode(true)
    calendar.querySelectorAll('.fc-toolbar-chunk').forEach((chunk) => {
      if (!chunk.querySelector('.fc-toolbar-title')) chunk.remove()
    })
    const shell = calendarContainer.value.cloneNode(false)
    shell.classList.add('calendar-export')
    shell.style.minHeight = `${Math.floor(pngHeight / scale)}px`
    shell.append(calendar)
    frame.setAttribute('aria-hidden', 'true')
    frame.inert = true
    Object.assign(frame.style, { position: 'fixed', top: '0', left: '-10000px', width: `${layoutWidth}px` })
    frame.append(shell)
    document.body.append(frame)
    await document.fonts?.ready
    await Promise.allSettled([...calendar.querySelectorAll('img')].map((image) => image.decode()))
    const { domToCanvas } = await import('modern-screenshot')
    const height = Math.ceil(shell.getBoundingClientRect().height)
    const rendered = await domToCanvas(shell, {
      width: layoutWidth, height, scale, backgroundColor: '#fff',
      font: { preferredFormat: 'woff2' }, drawImageInterval: 100,
    })
    const image = document.createElement('canvas')
    image.width = pngWidth
    image.height = pngHeight
    const context = image.getContext('2d')
    const ratio = Math.min(image.width / rendered.width, image.height / rendered.height)
    const width = rendered.width * ratio
    context.fillStyle = '#fff'
    context.fillRect(0, 0, image.width, image.height)
    context.drawImage(rendered, (image.width - width) / 2, 0, width, rendered.height * ratio)
    const blob = await new Promise((resolve) => image.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('日历图片生成失败')
    frame.remove()
    if (!calendarContainer.value) return
    const listBlob = await props.renderListPng(month, listEvents)
    if (!calendarContainer.value) return
    if (!listBlob) throw new Error('列表图片生成失败')
    exportFiles.value = [
      { name: `recordtrack-calendar-${month}.png`, label: '下载日历', url: URL.createObjectURL(blob) },
      { name: `recordtrack-list-${month}.png`, label: '下载列表', url: URL.createObjectURL(listBlob) },
    ]
    await nextTick()
    calendarContainer.value?.querySelectorAll('.calendar-export-files a').forEach((link) => link.click())
  } catch {
    emit('downloadError')
  } finally {
    frame.remove()
    exporting.value = false
  }
}

function openDay(cell) {
  selectedDate.value = cell.date
  dayDialog.value.showModal()
}

function openDayEvent(event) {
  dayDialog.value.close()
  emit('eventClick', event.extendedProps)
}

// 使用 shallowRef 避免 Vue 深度代理干扰 FullCalendar 内部回调
const calendarOptions = shallowRef({
  plugins: [dayGridPlugin, timeGridPlugin, interactionPlugin],
  initialView: 'dayGridMonth',
  datesSet: ({ view }) => {
    activeView.value = view.type
    const date = view.type === 'dayGridMonth' ? view.currentStart : view.calendar.getDate()
    emit('monthChange', view.calendar.formatIso(date, true).slice(0, 7))
  },
  dayCellDidMount: mountMonthCell,
  dayCellWillUnmount: unmountMonthCell,
  headerToolbar: {
    left: 'prev,next today',
    center: 'title',
    right: 'dayGridMonth,timeGridWeek,timeGridDay',
  },
  buttonText: {
    today: '今天',
    month: '月',
    week: '周',
    day: '日',
  },
  locale: 'zh-cn',
  timeZone: 'local',
  events: [],
  editable: false,
  selectable: true,
  navLinks: false,
  height: 'auto',
  eventDisplay: 'block',
  displayEventTime: false,
  eventContent: renderEventContent,
  dateClick: (arg) => {
    emit('dateClick', arg.dateStr, Boolean(arg.jsEvent.target.closest('.fc-daygrid-day-number')))
  },
  eventClick: (arg) => {
    emit('eventClick', arg.event)
  },
})

// 切换视图或更新数据时，同步 FullCalendar 的原生事件。
function syncEvents(newEvents) {
  const api = calendarRef.value?.getApi()
  if (!api) return
  api.batchRendering(() => {
    api.removeAllEvents()
    newEvents.forEach((event) => api.addEvent(event))
  })
}

onMounted(() => {
  narrow.addEventListener('change', updateEventLimit)
  syncEvents(nativeEvents.value)
})
onBeforeUnmount(() => {
  narrow.removeEventListener('change', updateEventLimit)
  clearExportFiles()
})

watch(nativeEvents, syncEvents, { flush: 'post' })
</script>

<style scoped>
.calendar-container {
  height: 100%;
  padding: 0;
}

:deep(.fc) {
  font-size: 14px;
  --fc-button-bg-color: #262626;
  --fc-button-border-color: #262626;
  --fc-button-hover-bg-color: #404040;
  --fc-button-hover-border-color: #404040;
  --fc-button-active-bg-color: #525252;
  --fc-button-active-border-color: #525252;
  --fc-today-bg-color: rgba(115, 115, 115, .10);
  --fc-border-color: var(--rt-line);
}
:deep(.fc .fc-toolbar-title) {
  font-size: 1.2em;
}
:deep(.fc .fc-button) {
  font-size: 0.85em;
}
:deep(.fc .fc-event) {
  border-width: .5px;
  padding: 1px 3px;
}
:deep(.fc .calendar-event-content) {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  max-height: 2.4em;
  white-space: normal;
  overflow-wrap: anywhere;
  word-break: break-word;
  font-size: 11px;
  line-height: 1.2;
}
:deep(.calendar-participants) {
  --participant-size: 15px;
  width: var(--participant-size);
  height: var(--participant-size);
  vertical-align: -3px;
  margin-right: 2px;
  object-fit: contain;
}
:deep(.fc .calendar-event-title) {
  font-family: var(--rt-font);
  font-weight: 500;
  letter-spacing: -.2px;
}

:deep(.fc-dayGridMonth-view) {
  --fc-border-color: var(--rt-line);
  --fc-today-bg-color: var(--rt-soft);
}
:deep(.fc-dayGridMonth-view .fc-col-header-cell) {
  background: var(--rt-paper);
  color: var(--rt-muted);
}
:deep(.fc-dayGridMonth-view .fc-daygrid-day-frame) {
  min-height: 84px;
}
:deep(.fc-dayGridMonth-view .fc-daygrid-day-events) {
  margin: 0;
  min-height: 0;
}
:deep(.fc-dayGridMonth-view .fc-daygrid-day-number) {
  display: grid;
  place-items: center;
  min-width: 24px;
  height: 24px;
  margin: 4px;
  padding: 0 3px;
  font-variant-numeric: tabular-nums;
}
:deep(.fc-dayGridMonth-view .fc-day-today .fc-daygrid-day-number) {
  color: white;
  background: var(--rt-accent);
  border-radius: 999px;
}
.month-events {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 0 3px 4px;
}
:deep(.fc .month-event), .month-more {
  min-width: 0;
  text-align: left;
  color: #191919;
  cursor: pointer;
  border-radius: 4px;
}
:deep(.fc .month-event) {
  margin: 0;
  border: 1px solid #ddd8e4;
  background: #fff;
}
.month-event .calendar-event-title {
  font-weight: 600;
}
@media (min-width: 801px) {
  .month-event .calendar-event-content { -webkit-line-clamp: 3; max-height: 3.6em; }
  :deep(.fc-dayGridMonth-view .fc-daygrid-day-number) { cursor: pointer; }
}
.month-more {
  align-self: start;
  padding: 2px 4px;
  min-height: 24px;
  border: 0;
  background: transparent;
  font-size: 11px;
  font-weight: 650;
}
:deep(.fc .month-event:hover), .month-more:hover {
  background: #f1f1f1;
}
.month-event:focus-visible, .month-more:focus-visible {
  outline: 2px solid #252525;
  outline-offset: -2px;
}
:deep(.fc-dayGridMonth-view .fc-day-other) {
  background: #f5f4f7;
}
:deep(.fc-dayGridMonth-view .fc-day-other .fc-daygrid-day-top) {
  opacity: 1;
  color: #706a78;
}
:deep(.fc-dayGridMonth-view .fc-day-other .month-event) {
  background: transparent;
  border-color: transparent;
  color: #676170;
}
:deep(.fc-dayGridMonth-view .fc-day-other .month-event:hover) {
  background: #ece9ef;
}
:deep(.fc-dayGridMonth-view .fc-day-other .calendar-event-title) {
  font-weight: 500;
}
:deep(.fc-dayGridMonth-view .fc-day-other .calendar-participants) {
  filter: grayscale(1);
  opacity: .62;
}
.month-dialog {
  width: min(420px, calc(100% - 32px));
  border: 1px solid #ccc;
  border-radius: 12px;
  padding: 16px;
  color: #191919;
}
.month-dialog::backdrop { background: #0005; }
.month-dialog-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}
.month-dialog-events { display: grid; gap: 6px; }
.month-dialog button {
  min-height: 44px;
  padding: 6px 10px;
  text-align: left;
  color: inherit;
  font: inherit;
  border: 1px solid #ddd;
  border-radius: 6px;
  background: white;
  cursor: pointer;
}

@media (max-width: 600px) {
  :deep(.fc) { font-size: 12px; }
  :deep(.fc .fc-header-toolbar) { flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
  :deep(.fc .fc-toolbar-chunk:nth-child(2)) { order: -1; width: 100%; text-align: center; }
  :deep(.fc .fc-toolbar-title) { font-size: 1.08rem; }
  :deep(.fc .fc-button) { padding: .35em .5em; }
  :deep(.fc .fc-daygrid-day-number) { padding: 3px; }
  :deep(.fc .fc-event:not(.month-event)) { margin-top: 1px; }
  :deep(.fc .fc-event) { padding: 1px 2px; }
  :deep(.fc .calendar-event-content) { max-height: 2.3em; font-size: 9.5px; line-height: 1.15; }
  :deep(.fc .calendar-event-title) { letter-spacing: -.25px; }
  :deep(.fc-dayGridMonth-view .fc-daygrid-day-frame) { min-height: 72px; }
  .month-events { padding-inline: 1px; }
  :deep(.calendar-participants) { --participant-size: 12px; margin-right: 1px; }
  .month-event .calendar-event-title { font-weight: 500; }
}
@media (max-width: 360px) {
  :deep(.fc .fc-button) { font-size: .75em; }
  :deep(.fc .calendar-event-content) { font-size: 9px; }
}
.calendar-export-tools { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-bottom: 8px; }
.calendar-export-button { min-height: 44px; padding: 0 10px; border: 1px solid var(--rt-ink); border-radius: 6px; background: var(--rt-ink); color: white; font: inherit; cursor: pointer; }
.calendar-export-button:disabled { opacity: .6; cursor: wait; }
.calendar-export-files { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 12px; color: var(--rt-muted); }
.calendar-export-files a { display: inline-flex; align-items: center; min-height: 44px; color: var(--rt-accent); }
.calendar-export { box-sizing: border-box; width: 100%; height: auto; padding: 16px 9px 7px; background: white; }
.calendar-export :deep(.fc .fc-header-toolbar) { justify-content: center; margin-bottom: 26px; }
.calendar-export :deep(.fc .fc-toolbar-title) { font-size: 17px; }
/* FullCalendar sets pixel widths for the live viewport; the export has its own width. */
.calendar-export :deep(.fc-col-header),
.calendar-export :deep(.fc-daygrid-body),
.calendar-export :deep(.fc-scrollgrid-sync-table) { width: 100% !important; }
.calendar-export :deep(.fc-daygrid-day-frame) { min-height: 92px; }
.calendar-export :deep(.fc .calendar-event-content) { font-size: 11px; line-height: 1.2; -webkit-line-clamp: 3; max-height: 3.6em; }
.calendar-export :deep(.calendar-participants) { --participant-size: 15px; }
</style>
