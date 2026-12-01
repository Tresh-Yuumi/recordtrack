<template>
  <div class="calendar-container">
    <FullCalendar ref="calendarRef" :options="calendarOptions" />
    <Teleport v-for="cell in monthCells" :key="cell.targetId" :to="cell.target">
      <div v-if="cell.events.length" class="month-events">
        <button
          v-for="event in cell.events.slice(0, eventLimit)"
          :key="event.id"
          type="button"
          class="fc-event month-event"
          :title="event.title"
          @click.stop="emit('eventClick', event.extendedProps)"
        >
          <span class="calendar-event-content">
            <span v-if="event.extendedProps.artistIcons" class="calendar-event-icons">{{ event.extendedProps.artistIcons }}</span><span class="calendar-event-title">{{ event.title }}</span>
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
          {{ event.extendedProps.artistIcons }} {{ event.title }}
        </button>
      </div>
    </dialog>
  </div>
</template>

<script setup>
import { ref, shallowRef, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import FullCalendar from '@fullcalendar/vue3'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'
import { getFullCalendarEndDate, getInclusiveEndDate } from '../lib/dateRange.js'

const props = defineProps({
  events: { type: Array, default: () => [] },
  artists: { type: Array, default: () => [] },
})
const emit = defineEmits(['dateClick', 'eventClick'])

const calendarRef = ref(null)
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
  const eventArtists = getEventArtists(dbEvent)
  // 日历中仅显示艺人图标（爱心），不显示名字
  const artistIcons = eventArtists.map((a) => a.emoji || '').join('')

  const startStr = dbEvent.is_all_day
    ? dbEvent.start_date
    : `${dbEvent.start_date}T${dbEvent.start_time || '00:00'}`
  const calendarEndDate = getFullCalendarEndDate(dbEvent)
  const endStr = dbEvent.is_all_day
    ? calendarEndDate
    : `${calendarEndDate}T${dbEvent.end_time || '23:59'}`

  return {
    id: dbEvent.id,
    title: dbEvent.title,
    start: startStr,
    end: endStr,
    allDay: dbEvent.is_all_day,
    backgroundColor: '#737373',
    borderColor: '#525252',
    textColor: '#fff',
    extendedProps: { ...dbEvent, artistIcons },
  }
}

function renderEventContent(arg) {
  const content = document.createElement('div')
  content.className = 'calendar-event-content'

  const icons = document.createElement('span')
  icons.className = 'calendar-event-icons'
  icons.textContent = arg.event.extendedProps.artistIcons || ''

  const title = document.createElement('span')
  title.className = 'calendar-event-title'
  title.textContent = arg.event.title

  if (icons.textContent) content.append(icons)
  content.append(title)
  return { domNodes: [content] }
}

const fcEvents = computed(() => props.events.map(formatEventForCalendar))
const orderedEvents = computed(() => [...fcEvents.value].sort((a, b) => a.start.localeCompare(b.start)))

function eventsOn(date) {
  return orderedEvents.value.filter(({ extendedProps: event }) =>
    event.start_date <= date && getInclusiveEndDate(event) >= date)
}

const monthCells = computed(() => cellTargets.value.map((cell) => ({ ...cell, events: eventsOn(cell.date) })))
const selectedEvents = computed(() => eventsOn(selectedDate.value))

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
  views: { dayGridMonth: { eventDisplay: 'none' } },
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
    emit('dateClick', arg.dateStr)
  },
  eventClick: (arg) => {
    emit('eventClick', arg.event)
  },
})

// 首次挂载和后续数据变化时，都通过 FullCalendar 原生 API 同步事件。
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
  syncEvents(fcEvents.value)
})
onBeforeUnmount(() => narrow.removeEventListener('change', updateEventLimit))

watch(fcEvents, syncEvents, { flush: 'post' })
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
  --fc-border-color: #d4d4d4;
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
:deep(.fc .calendar-event-icons) {
  margin-right: 2px;
  font-size: 8px;
  white-space: nowrap;
}
:deep(.fc .calendar-event-title) {
  font-family: 'Arial Narrow', 'Roboto Condensed', 'Helvetica Neue Condensed', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-stretch: condensed;
  font-weight: 500;
  letter-spacing: -.2px;
}

:deep(.fc-dayGridMonth-view) {
  --fc-border-color: #e5e5e5;
}
:deep(.fc-dayGridMonth-view .fc-col-header-cell) {
  background: #f7f7f7;
  color: #595959;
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
  background: #292929;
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
  border: .5px solid #858585;
  background: #fff;
}
.month-event .calendar-event-title {
  font-weight: 600;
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
  :deep(.fc .calendar-event-icons) { margin-right: 1px; font-size: 7.5px; }
  :deep(.fc .calendar-event-title) { letter-spacing: -.25px; }
  :deep(.fc-dayGridMonth-view .fc-daygrid-day-frame) { min-height: 72px; }
  .month-events { padding-inline: 1px; }
  .month-event .calendar-event-title { font-weight: 500; }
}
@media (max-width: 360px) {
  :deep(.fc .fc-button) { font-size: .75em; }
  :deep(.fc .calendar-event-content) { font-size: 9px; }
  :deep(.fc .calendar-event-icons) { font-size: 7px; }
}
</style>
