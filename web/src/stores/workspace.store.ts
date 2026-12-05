import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Workspace } from '@/features/workspaces/types/workspace.types'
import {
  getWorkspaces,
  createWorkspace as apiCreateWorkspace,
  updateWorkspace as apiUpdateWorkspace,
  deleteWorkspace as apiDeleteWorkspace,
} from '@/features/workspaces/api/workspaces.api'
import { queryClient } from '@/app/providers/query-client'

const STORAGE_KEY = 'kivo_current_workspace_id'

function readStoredWorkspaceId(): string {
  if (typeof window === 'undefined') return ''
  try {
    return localStorage.getItem(STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

export const useWorkspaceStore = defineStore('workspace', () => {
  const workspaces = ref<Workspace[]>([])
  const currentWorkspaceId = ref<string>(readStoredWorkspaceId())
  const isLoading = ref(false)
  const isInitialized = ref(false)

  const currentWorkspace = computed(() => {
    if (!workspaces.value.length) return null
    const found = workspaces.value.find((w) => w.id === currentWorkspaceId.value)
    return found || workspaces.value[0] || null
  })

  async function fetchWorkspaces() {
    try {
      isLoading.value = true
      const list = await getWorkspaces()
      workspaces.value = list

      if (list.length > 0 && list[0]) {
        const previousId = currentWorkspaceId.value
        const stillExists = list.some((w) => w.id === previousId)
        if (!previousId || !stillExists) {
          switchWorkspace(list[0].id, Boolean(previousId) || isInitialized.value)
        }
      } else {
        currentWorkspaceId.value = ''
        if (typeof window !== 'undefined') {
          localStorage.removeItem(STORAGE_KEY)
        }
      }
      isInitialized.value = true
    } catch {
      // keep previous workspace state
    } finally {
      isLoading.value = false
    }
  }

  function switchWorkspace(workspaceId: string, invalidate = true) {
    if (currentWorkspaceId.value === workspaceId && isInitialized.value) return

    const previousWorkspaceId = currentWorkspaceId.value
    if (previousWorkspaceId) {
      void queryClient.cancelQueries({
        predicate: (q) => q.queryKey.includes(previousWorkspaceId),
      })
    }

    currentWorkspaceId.value = workspaceId
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, workspaceId)
    }

    if (invalidate) {
      void queryClient.invalidateQueries()
    }
  }

  function reset() {
    workspaces.value = []
    currentWorkspaceId.value = ''
    isInitialized.value = false
    isLoading.value = false
    if (typeof window !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY)
    }
  }

  async function createWorkspace(name: string): Promise<Workspace> {
    const created = await apiCreateWorkspace({ name })
    await fetchWorkspaces()
    switchWorkspace(created.id)
    return created
  }

  async function updateWorkspace(id: string, name: string): Promise<Workspace> {
    const updated = await apiUpdateWorkspace(id, { name })
    await fetchWorkspaces()
    return updated
  }

  async function deleteWorkspace(id: string): Promise<void> {
    await apiDeleteWorkspace(id)
    const remaining = workspaces.value.filter((w) => w.id !== id)
    if (currentWorkspaceId.value === id) {
      if (remaining.length > 0 && remaining[0]) {
        switchWorkspace(remaining[0].id)
      } else {
        currentWorkspaceId.value = ''
        if (typeof window !== 'undefined') {
          localStorage.removeItem(STORAGE_KEY)
        }
      }
    }
    await fetchWorkspaces()
  }

  return {
    workspaces,
    currentWorkspaceId,
    currentWorkspace,
    isLoading,
    isInitialized,
    fetchWorkspaces,
    switchWorkspace,
    createWorkspace,
    updateWorkspace,
    deleteWorkspace,
    reset,
  }
})
