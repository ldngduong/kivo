import { watch, onMounted, onUnmounted } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { useAuthStore } from '@/stores/auth.store'

interface RealtimeChangePayload {
  type: 'change'
  workspaceId?: string
  entity: 'task' | 'board' | 'bookmark' | 'reminder' | 'note' | 'inbox'
  id?: string
  action: 'created' | 'updated' | 'deleted'
  ts: string
}

function resolveEventsUrl(): string {
  const apiBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '')
  if (apiBase) {
    return apiBase.endsWith('/api/v1') ? `${apiBase}/events/stream` : `${apiBase}/api/v1/events/stream`
  }
  return '/api/v1/events/stream'
}

/**
 * Opens a single authenticated SSE connection per active tab and invalidates
 * targeted TanStack Query caches whenever another tab/device or background
 * worker mutates tasks, bookmarks, reminders, notes, or inbox items.
 */
export function useRealtimeSync() {
  const queryClient = useQueryClient()
  const authStore = useAuthStore()
  let source: EventSource | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let reconnectAttempt = 0
  let disposed = false

  function clearReconnectTimer() {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
  }

  function disconnect() {
    clearReconnectTimer()
    if (source) {
      source.close()
      source = null
    }
  }

  function scheduleReconnect() {
    if (disposed || !authStore.isAuthenticated || reconnectTimer !== null) return
    const delayMs = Math.min(30_000, 2_000 * Math.pow(2, reconnectAttempt))
    reconnectAttempt = Math.min(reconnectAttempt + 1, 5)
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      connect()
    }, delayMs)
  }

  function connect() {
    if (
      disposed ||
      typeof window === 'undefined' ||
      typeof EventSource === 'undefined' ||
      !authStore.isAuthenticated ||
      source
    ) {
      return
    }

    const es = new EventSource(resolveEventsUrl(), { withCredentials: true })
    source = es

    es.onopen = () => {
      reconnectAttempt = 0
    }

    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) {
        if (source === es) {
          source = null
        }
        scheduleReconnect()
      }
    }

    es.addEventListener('change', (rawEvent: MessageEvent) => {
      try {
        const payload = JSON.parse(rawEvent.data) as RealtimeChangePayload
        switch (payload.entity) {
          case 'task':
            void queryClient.invalidateQueries({ queryKey: ['tasks'] })
            void queryClient.invalidateQueries({ queryKey: ['agenda'] })
            void queryClient.invalidateQueries({ queryKey: ['reminders'] })
            break
          case 'board':
            void queryClient.invalidateQueries({ queryKey: ['boards'] })
            void queryClient.invalidateQueries({ queryKey: ['tasks'] })
            break
          case 'bookmark':
            void queryClient.invalidateQueries({ queryKey: ['bookmarks'] })
            void queryClient.invalidateQueries({ queryKey: ['bookmark-collections'] })
            void queryClient.invalidateQueries({ queryKey: ['bookmark-tags'] })
            break
          case 'reminder':
            void queryClient.invalidateQueries({ queryKey: ['reminders'] })
            void queryClient.invalidateQueries({ queryKey: ['agenda'] })
            break
          case 'note':
            void queryClient.invalidateQueries({ queryKey: ['notes'] })
            break
          case 'inbox':
            void queryClient.invalidateQueries({ queryKey: ['inbox'] })
            break
        }
      } catch {
        // ignore unparseable event payloads
      }
    })
  }

  function handleAuthExpired() {
    disconnect()
  }

  watch(
    () => authStore.isAuthenticated,
    (isAuthed) => {
      if (isAuthed) {
        reconnectAttempt = 0
        connect()
      } else {
        disconnect()
      }
    },
  )

  onMounted(() => {
    window.addEventListener('auth:expired', handleAuthExpired)
    connect()
  })

  onUnmounted(() => {
    disposed = true
    window.removeEventListener('auth:expired', handleAuthExpired)
    disconnect()
  })
}
