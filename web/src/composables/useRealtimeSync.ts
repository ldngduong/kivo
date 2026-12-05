import { onMounted, onUnmounted } from 'vue'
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
  const apiBase = import.meta.env.VITE_API_BASE_URL
  if (apiBase && /^https?:\/\//i.test(apiBase)) {
    const clean = apiBase.replace(/\/+$/, '')
    return clean.endsWith('/api/v1') ? `${clean}/events/stream` : `${clean}/api/v1/events/stream`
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

  function connect() {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
      return
    }
    if (!authStore.isAuthenticated || source) {
      return
    }

    source = new EventSource(resolveEventsUrl(), { withCredentials: true })

    source.addEventListener('change', (rawEvent: MessageEvent) => {
      try {
        const payload = JSON.parse(rawEvent.data) as RealtimeChangePayload
        switch (payload.entity) {
          case 'task':
            void queryClient.invalidateQueries({ queryKey: ['tasks'] })
            void queryClient.invalidateQueries({ queryKey: ['agenda'] })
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

  function disconnect() {
    if (source) {
      source.close()
      source = null
    }
  }

  onMounted(() => {
    connect()
  })

  onUnmounted(() => {
    disconnect()
  })
}
