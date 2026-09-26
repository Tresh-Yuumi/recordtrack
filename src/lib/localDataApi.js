const DEFAULT_TIMEOUT_MS = 6000
let dataRequest

async function requestJson(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { credentials: 'same-origin', ...options, signal: controller.signal })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) {
      const error = new Error(result.error || `请求失败（${response.status}）`)
      error.status = response.status
      throw error
    }
    return result
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('数据请求超时，请重试')
    throw error
  } finally {
    clearTimeout(timeoutId)
  }
}

export function fetchLocalData() {
  dataRequest ||= requestJson('/api/data').finally(() => {
    window.setTimeout(() => { dataRequest = null }, 100)
  })
  return dataRequest
}

export async function uploadLocalImage(file) {
  const form = new FormData()
  form.append('image', file)
  const result = await requestJson('/api/images', { method: 'POST', body: form }, 15000)
  return result.url
}

export function removeLocalImage(url) {
  return requestJson('/api/images', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  })
}
