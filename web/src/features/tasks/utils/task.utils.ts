/**
 * Hàm chuẩn hóa tên cột hiển thị theo đa ngôn ngữ (i18n).
 * Nếu tên cột trong database là 'To do', 'In progress', 'Done' thì dịch sang ngôn ngữ tương ứng.
 */
export function formatColumnName(name: string, t: (key: string) => string): string {
  const normalized = name.trim().toLowerCase()
  if (normalized === 'to do' || normalized === 'todo') {
    return t('tasks.columns.todo')
  }
  if (normalized === 'in progress' || normalized === 'doing') {
    return t('tasks.columns.inProgress')
  }
  if (normalized === 'done' || normalized === 'completed') {
    return t('tasks.columns.done')
  }
  return name
}

/**
 * Trả về URL hợp lệ để render ảnh thẻ task hoặc checklist item.
 * Khi frontend chạy tách subdomain với API (VITE_API_BASE_URL là URL tuyệt đối),
 * tự động ghép origin của API cho đường dẫn `/api/v1/...`.
 */
export function resolveImageUrl(url?: string | null): string {
  if (!url) return ''
  if (url.startsWith('/api/v1/')) {
    const apiBase = import.meta.env.VITE_API_BASE_URL
    if (apiBase && /^https?:\/\//i.test(apiBase)) {
      try {
        return `${new URL(apiBase).origin}${url}`
      } catch {
        return url
      }
    }
  }
  return url
}
