<template>
  <n-config-provider :locale="zhCN" :theme-overrides="themeOverrides">
    <div v-if="accessMode === 'landing'" class="entry-page">
      <section class="entry-card">
        <div class="entry-icon">📅</div>
        <h1>RecordTrack</h1>
        <p>请选择访问方式</p>
        <n-button size="large" block @click="enterViewer">
          <span class="entry-button-text"><b>👀 查看行程</b><small>无需密码，仅浏览行程</small></span>
        </n-button>
        <n-button type="primary" size="large" block @click="showLogin = true">
          <span class="entry-button-text"><b>🔐 管理行程</b><small>输入密码，可新增、编辑和删除</small></span>
        </n-button>
      </section>
    </div>

    <div v-else class="app-wrapper">
      <header class="app-header">
        <h1 class="app-title">RecordTrack <span>行程</span></h1>
        <div class="header-actions">
          <n-tag size="small" :type="isAdmin ? 'success' : 'default'">
            {{ isAdmin ? '管理模式' : '查看模式' }}
          </n-tag>
          <template v-if="isAdmin">
            <n-button class="desktop-only" type="primary" size="small" @click="openCreate(todayLocal())" @mouseenter="preloadEventModal">
            <span class="button-label">＋ 新增行程</span>
            </n-button>
            <n-button class="desktop-only" size="small" @click="quickEntryVisible = true">快速录入</n-button>
            <n-button class="desktop-only" size="small" @click="handleLogout">退出管理</n-button>
            <n-button class="mobile-only" size="small" @click="handleLogout">退出</n-button>
          </template>
          <n-button v-else type="primary" size="small" @click="showLogin = true">🔐 管理</n-button>
        </div>
      </header>


      <section class="filter-bar">
        <div class="filter-row">
          <div class="artist-filters" aria-label="筛选艺人">
            <button type="button" class="filter-tag" :aria-pressed="!activeFilter" @click="activeFilter = null">全部艺人</button>
            <button
              v-for="artist in artists" :key="artist.id" type="button" class="filter-tag"
              :aria-pressed="activeFilter === artist.id"
              @click="toggleFilter(artist.id)"
            ><ParticipantMark :artists="[artist]" /> {{ artist.name }}</button>
          </div>
          <nav class="view-switch" aria-label="行程视图">
            <button type="button" :aria-pressed="viewMode === 'calendar'" @click="viewMode = 'calendar'">日历</button>
            <button type="button" :aria-pressed="viewMode === 'list'" @click="viewMode = 'list'">列表</button>
            <button type="button" :aria-pressed="viewMode === 'monthly'" @click="viewMode = 'monthly'">月度卡片</button>
          </nav>
        </div>
      </section>

      <main :class="viewMode === 'calendar' ? 'calendar-layout' : 'content-area'" @mouseenter="preloadEventModal">
        <template v-if="viewMode === 'calendar'">
          <div class="content-area">
            <CalendarView ref="calendarView" :events="filteredEvents" :artists="artists" :loading="loading"
              :list-events="events" :render-list-png="renderCalendarListPng"
              @date-click="handleDateClick" @month-change="handleCalendarMonthChange" @event-click="openDetail"
              @download-error="message.error('日历和列表导出失败，请稍后重试')"
            />
          </div>
          <aside class="content-area calendar-agenda" aria-label="日历当月行程">
            <EventListView ref="calendarAgenda" :events="filteredEvents" :artists="artists" :month="calendarMonth"
              :focus-date="calendarFocusDate" compact @event-click="openDetail"
            />
          </aside>
        </template>
        <EventListView v-else-if="viewMode === 'list'" :events="filteredEvents" :export-events="events" :artists="artists"
          @event-click="openDetail" @download-error="message.error('列表图片导出失败，请稍后重试')"
        />
        <MonthlyCardView
          v-else
          :events="filteredEvents"
          :artists="artists"
          :is-admin="isAdmin"
          :uploading-event-id="monthlyImageUploadingId"
          @event-click="openDetail"
          @image-upload="handleMonthlyImageUpload"
          @download-error="message.error('海报下载失败，请稍后重试')"
        />
      </main>

      <section v-if="isAdmin || calendarView?.canExport" class="data-management">
        <n-text class="data-management-title" depth="3">数据管理</n-text>
        <n-space :size="8" align="center">
          <n-button v-if="isAdmin" size="small" @click="handleExport" :loading="loading">📥 导出备份</n-button>
          <n-upload v-if="isAdmin" :show-file-list="false" accept=".json" :custom-request="handleImport">
            <n-button size="small" :loading="loading">📤 导入备份</n-button>
          </n-upload>
          <n-button v-if="calendarView?.canExport" size="small" type="primary"
            :disabled="loading || calendarView.exporting" :loading="calendarView.exporting"
            :aria-busy="calendarView.exporting" @click="calendarView.downloadCalendar()"
          >{{ calendarView.exporting ? '生成中…' : '导出日历和列表' }}</n-button>
          <div v-if="calendarView?.canExport && calendarView.exportFiles.length" class="data-export-files">
            <span role="status">若未自动下载：</span>
            <a v-for="file in calendarView.exportFiles" :key="file.name" :href="file.url" :download="file.name">{{ file.label }}</a>
          </div>
        </n-space>
      </section>

      <div v-if="isAdmin && !modalVisible && !quickEntryVisible" class="mobile-fab-group">
        <button class="mobile-fab mobile-fab-quick" aria-label="快速录入" @click="quickEntryVisible = true">⚡</button>
        <button class="mobile-fab mobile-fab-add" aria-label="新增行程" @click="openCreate(todayLocal())">＋</button>
      </div>

      <EventModal
        :show="modalVisible" :mode="modalMode" :artists="artists" :edit-data="selectedEvent" :can-edit="isAdmin"
        @update:show="modalVisible = $event" @mode-change="modalMode = $event"
        @submit="handleSubmit" @delete="handleDelete" @upload="handleImageUpload"
      />

      <QuickEntryModal
        :show="quickEntryVisible" :artists="artists" :events="events"
        @update:show="quickEntryVisible = $event" @submit="handleQuickEntrySubmit"
      />

    </div>

    <n-modal v-model:show="showLogin" preset="card" title="进入管理模式" class="login-modal" :mask-closable="false">
      <n-input
        v-model:value="adminPassword" type="password" show-password-on="mousedown"
        placeholder="请输入管理密码" :disabled="loginLoading" @keyup.enter="handleLogin"
      />
      <template #footer>
        <n-space justify="end">
          <n-button @click="showLogin = false">取消</n-button>
          <n-button type="primary" :loading="loginLoading" @click="handleLogin">进入管理模式</n-button>
        </n-space>
      </template>
    </n-modal>
  </n-config-provider>
</template>

<script setup>
import { ref, computed, onMounted, defineAsyncComponent } from 'vue'
import { NConfigProvider, NButton, NSpace, NTag, NUpload, NModal, NInput, createDiscreteApi, zhCN } from 'naive-ui'
import EventListView from './components/EventListView.vue'
import ParticipantMark from './components/ParticipantMark.vue'
import { useCalendar } from './composables/useCalendar.js'
import { getAdminSession, loginAdmin, logoutAdmin } from './lib/adminApi.js'

const props = defineProps({ initialMode: { type: String, default: 'viewer' } })
const CalendarView = defineAsyncComponent(() => import('./components/CalendarView.vue'))
const MonthlyCardView = defineAsyncComponent(() => import('./components/MonthlyCardView.vue'))
const EventModal = defineAsyncComponent(() => import('./components/EventModal.vue'))
const preloadEventModal = () => import('./components/EventModal.vue')
const QuickEntryModal = defineAsyncComponent(() => import('./components/QuickEntryModal.vue'))
const { message, dialog } = createDiscreteApi(['message', 'dialog'])
const { loading, fetchArtists, addEvent, updateEvent, deleteEvent, fetchEvents, uploadImage, removeImage, exportData, importData } = useCalendar()

const artists = ref([])
const events = ref([])
const monthlyImageUploadingId = ref(null)
const activeFilter = ref(null)
const modalVisible = ref(false)
const modalMode = ref('create')
const selectedEvent = ref(null)
const accessMode = ref(props.initialMode === 'admin' ? 'landing' : 'viewer')
const quickEntryVisible = ref(false)
const showLogin = ref(props.initialMode === 'admin')
const adminPassword = ref('')
const loginLoading = ref(false)
const viewMode = ref(window.matchMedia('(max-width: 767px)').matches ? 'list' : 'calendar')
const calendarMonth = ref(todayLocal().slice(0, 7))
const calendarFocusDate = ref('')
const calendarView = ref(null)
const calendarAgenda = ref(null)
function renderCalendarListPng(month, listEvents) {
  return calendarAgenda.value?.renderListPng(month, listEvents)
}
const isAdmin = computed(() => accessMode.value === 'admin')
const ADMIN_SESSION_CACHE_KEY = 'record-track-admin-session'
const ADMIN_SESSION_CACHE_TTL = 5 * 60 * 1000

function readAdminSessionCache() {
  try {
    const cached = JSON.parse(sessionStorage.getItem(ADMIN_SESSION_CACHE_KEY) || 'null')
    if (!cached || Date.now() - cached.checkedAt > ADMIN_SESSION_CACHE_TTL) return null
    return Boolean(cached.isAdmin)
  } catch {
    return null
  }
}

function writeAdminSessionCache(isAdmin) {
  try {
    sessionStorage.setItem(ADMIN_SESSION_CACHE_KEY, JSON.stringify({
      isAdmin: Boolean(isAdmin),
      checkedAt: Date.now(),
    }))
  } catch {
    // 浏览器禁用会话存储时不影响正常使用。
  }
}

async function restoreAdminSession() {
  const cached = readAdminSessionCache()
  if (cached !== null) {
    if (cached) {
      accessMode.value = 'admin'
      showLogin.value = false
    }
    return
  }
  const admin = await getAdminSession({ timeoutMs: 2500 })
  writeAdminSessionCache(admin)
  if (admin) {
    accessMode.value = 'admin'
    showLogin.value = false
  }
}


const filteredEvents = computed(() => {
  if (!activeFilter.value) return events.value
  return events.value.filter((event) => {
    const ids = event.artist_ids?.length ? event.artist_ids : (event.artist_id ? [event.artist_id] : [])
    return ids.includes(activeFilter.value)
  })
})

onMounted(async () => {
  if (new URLSearchParams(location.search).get('mode') === 'view') accessMode.value = 'viewer'
  await Promise.allSettled([
    loadData(),
    props.initialMode === 'admin' ? restoreAdminSession() : Promise.resolve(),
  ])
})

async function loadData() {
  try {
    const [artistData, eventData] = await Promise.all([fetchArtists(), fetchEvents()])
    artists.value = artistData
    events.value = eventData
  } catch (error) {
    message.error('加载数据失败：' + error.message)
  }
}

function enterViewer() { accessMode.value = 'viewer' }
function todayLocal() {
  const now = new Date()
  const offset = now.getTimezoneOffset() * 60000
  return new Date(now.getTime() - offset).toISOString().slice(0, 10)
}
function toggleFilter(id) { activeFilter.value = activeFilter.value === id ? null : id }
function handleCalendarMonthChange(month) {
  if (calendarMonth.value === month) return
  calendarMonth.value = month
  calendarFocusDate.value = ''
}

function handleDateClick(date, isDateNumber) {
  const day = date.slice(0, 10)
  calendarFocusDate.value = day
  if (isDateNumber && window.matchMedia('(min-width: 801px)').matches) return
  if (isAdmin.value) openCreate(date)
}

function openCreate(date) {
  if (!isAdmin.value) return
  selectedEvent.value = { start_date: date, end_date: date, is_all_day: false, artist_ids: [], hashtags: [], image_urls: [] }
  modalMode.value = 'create'
  modalVisible.value = true
}

function openDetail(event) {
  selectedEvent.value = event.extendedProps || event
  modalMode.value = 'detail'
  modalVisible.value = true
}

async function handleLogin() {
  if (!adminPassword.value) return message.warning('请输入管理密码')
  loginLoading.value = true
  try {
    await loginAdmin(adminPassword.value)
    writeAdminSessionCache(true)
    accessMode.value = 'admin'
    showLogin.value = false
    adminPassword.value = ''
    message.success('已进入管理模式')
  } catch (error) {
    message.error(error.message)
  } finally { loginLoading.value = false }
}

async function handleLogout() {
  writeAdminSessionCache(false)
  await logoutAdmin()
  accessMode.value = 'viewer'
  modalVisible.value = false
  message.success('已退出管理模式')
}

async function handleSubmit(payload) {
  if (!isAdmin.value) return
  try {
    if (modalMode.value === 'create') {
      await addEvent(payload)
      message.success('行程已创建')
    } else {
      await updateEvent(selectedEvent.value.id, payload)
      message.success('行程已更新')
    }
    modalVisible.value = false
    events.value = await fetchEvents()
  } catch (error) {
    if (error.status === 401) accessMode.value = 'viewer'
    message.error('操作失败：' + error.message)
  }
}


async function handleQuickEntrySubmit(payloads, done) {
  if (!isAdmin.value) return done(false)
  let created = 0
  try {
    for (const payload of payloads) {
      await addEvent(payload)
      created += 1
    }
    events.value = await fetchEvents()
    message.success(`成功创建 ${created} 条行程`)
    done(true)
  } catch (error) {
    events.value = await fetchEvents()
    if (error.status === 401) accessMode.value = 'viewer'
    message.error(`已创建 ${created} 条，后续保存失败：${error.message}`)
    done(false)
  }
}
function handleDelete(eventId) {
  if (!isAdmin.value) return
  dialog.warning({
    title: '确认删除行程', content: `确定删除“${selectedEvent.value?.title || '该行程'}”吗？此操作无法撤销。`,
    positiveText: '删除', negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await deleteEvent(eventId)
        modalVisible.value = false
        events.value = await fetchEvents()
        message.success('行程已删除')
      } catch (error) { message.error('删除失败：' + error.message) }
    },
  })
}

async function handleImageUpload(file, callback) {
  try { callback(await uploadImage(file)); message.success('图片上传成功') }
  catch (error) { message.error('图片上传失败：' + error.message) }
}
async function handleMonthlyImageUpload({ event, file }) {
  if (!isAdmin.value || !event?.id || !file) return
  if (!file.type?.startsWith('image/')) return message.error('请选择图片文件')
  if (file.size > 5 * 1024 * 1024) return message.error('图片大小不能超过 5MB')
  monthlyImageUploadingId.value = event.id
  let uploadedUrl = ''
  try {
    uploadedUrl = await uploadImage(file)
    await updateEvent(event.id, { card_image_url: uploadedUrl })
    if (event.card_image_url && event.card_image_url !== uploadedUrl) {
      removeImage(event.card_image_url).catch(() => {})
    }
    events.value = await fetchEvents()
    message.success('卡片图片已更新')
  } catch (error) {
    if (uploadedUrl) removeImage(uploadedUrl).catch(() => {})
    if (error.status === 401) accessMode.value = 'viewer'
    message.error('卡片图片上传失败：' + error.message)
  } finally {
    monthlyImageUploadingId.value = null
  }
}
async function handleExport() {
  try { await exportData(); message.success('备份导出成功') }
  catch (error) { message.error('导出失败：' + error.message) }
}
async function handleImport({ file }) {
  try {
    const result = await importData(file.file)
    message.success(`导入成功！${result.artistCount} 位艺人，${result.eventCount} 条行程`)
    await loadData()
  } catch (error) { message.error('导入失败：' + error.message) }
}

const themeOverrides = {
  common: {
    fontFamily: "Rubik, 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', Arial, sans-serif",
    primaryColor: '#262626',
    primaryColorHover: '#404040',
    primaryColorPressed: '#171717',
    primaryColorSuppl: '#525252',
    successColor: '#525252',
    successColorHover: '#737373',
    successColorPressed: '#404040',
    borderColor: '#d4d4d4',
    textColorBase: '#262626',
  },
}
</script>

<style>
* { box-sizing: border-box; }
.entry-page { min-height: 100dvh; display: grid; place-items: center; padding: 24px; }
.entry-icon { font-size: 42px; }.entry-card h1 { margin: 8px 0 4px; }.entry-card p { color: #737373; margin: 0 0 28px; }
.entry-card .n-button { height: auto; min-height: 62px; margin-top: 12px; }
.entry-button-text { display: flex; flex-direction: column; gap: 3px; }.entry-button-text small { font-weight: 400; opacity: .72; }
.app-wrapper { max-width: 1320px; margin: 0 auto; padding: 18px clamp(10px, 3vw, 32px); min-height: 100vh; }
.app-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 0 14px; border-bottom: 2px solid var(--rt-ink); }
.app-title { margin: 0; font-size: clamp(20px, 4vw, 34px); letter-spacing: -.045em; white-space: nowrap; }
.app-title span { font-size: 12px; color: var(--rt-muted); letter-spacing: .04em; margin-left: 4px; }
.header-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
.content-area { min-width: 0; background: var(--rt-surface); border: 1px solid var(--rt-line); border-radius: 10px; padding: clamp(8px, 2vw, 20px); }
.calendar-agenda { display: none; }
@media (min-width: 801px) {
  .app-wrapper:has(.calendar-layout) { max-width: 1440px; padding-inline: 12px; }
  .calendar-layout { width: 100%; max-width: 1280px; margin-inline: auto; display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 14px; }
  .calendar-agenda { display: block; position: relative; padding: 0; }
}
.filter-bar { padding: 4px 0; }
.filter-row { display: flex; flex-direction: row-reverse; align-items: center; justify-content: space-between; gap: 12px; }
.artist-filters { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; min-width: 0; }
.filter-tag, .view-switch button { border: 0; color: var(--rt-ink); background: transparent; font: inherit; font-size: 13px; cursor: pointer; }
.filter-tag { min-height: 30px; display: inline-flex; gap: 4px; align-items: center; padding: 0 8px; border-radius: 7px; --participant-size: 20px; }
.filter-tag[aria-pressed=true], .filter-tag:hover { background: var(--rt-soft); }
.view-switch { display: flex; gap: 4px; }
.view-switch button { min-height: 30px; padding: 0 16px; white-space: nowrap; border-radius: 7px; }
.view-switch button[aria-pressed=true] { background: var(--rt-ink); color: white; font-weight: 600; }
.view-switch button[aria-pressed=false]:hover { background: var(--rt-soft); }
.mobile-only, .mobile-fab-group { display: none; }.login-modal { width: min(90vw, 420px); }
.data-management { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 12px; padding: 12px 16px; background: #fff; border: 1px solid #e5e5e5; border-radius: 10px; box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.data-management-title { flex: 0 0 auto; font-size: 13px; }
.data-export-files { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 12px; color: var(--rt-muted); }
.data-export-files a { color: var(--rt-accent); }
@media (max-width: 767px) {
  .app-wrapper { padding-top: max(10px, env(safe-area-inset-top)); padding-bottom: calc(84px + env(safe-area-inset-bottom)); }
  .app-header { position: sticky; top: 0; z-index: 20; background: var(--rt-paper); padding: 6px 0 8px; }
  .button-label, .desktop-only { display: none !important; }.header-actions { gap: 6px; }
  .mobile-only { display: inline-flex; }
  .filter-row { flex-direction: column-reverse; align-items: stretch; gap: 4px; }
  .filter-tag, .view-switch button { min-height: 32px; }
  .artist-filters { justify-content: space-between; }.filter-tag { padding-inline: 4px; font-size: 12px; --participant-size: 18px; }
  .view-switch { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .view-switch button { padding: 0 4px; }
  .content-area { border-radius: 8px; }
  .data-management { align-items: flex-start; flex-direction: column; padding: 10px 12px; }
  .mobile-fab-group { display: flex; align-items: center; gap: 10px; position: fixed; right: max(18px, env(safe-area-inset-right)); bottom: calc(18px + env(safe-area-inset-bottom)); z-index: 30; }
  .mobile-fab { display: grid; place-items: center; border: 0; border-radius: 50%; cursor: pointer; }
  .mobile-fab-quick { width: 48px; height: 48px; border: 1px solid #a3a3a3; background: #fff; color: #262626; font-size: 21px; box-shadow: 0 6px 20px rgba(0,0,0,.16); }
  .mobile-fab-add { width: 56px; height: 56px; background: #262626; color: #fff; font-size: 30px; box-shadow: 0 8px 24px rgba(0,0,0,.28); }
}
@media (max-width: 360px) { .app-title { font-size: 17px; }.header-actions { gap: 4px; }.header-actions .n-tag { display: none; } }
@media (max-height: 500px) and (orientation: landscape) { .app-header { position: static; }.app-wrapper { padding-bottom: 60px; } }
</style>
