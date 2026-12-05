<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { RouterView, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth.store'
import { useWorkspaceStore } from '@/stores/workspace.store'
import { useUiStore } from '@/stores/ui.store'
import { queryClient } from '@/app/providers/query-client'
import ConfirmDialogHost from '@/components/common/ConfirmDialogHost.vue'

const router = useRouter()
const authStore = useAuthStore()
const workspaceStore = useWorkspaceStore()
const uiStore = useUiStore()

function handleAuthExpired() {
  const wasInitialized = authStore.isInitialized
  authStore.clearAuth()
  workspaceStore.reset()
  uiStore.isQuickSearchOpen = false
  uiStore.isInboxOpen = false
  queryClient.clear()

  // During initial route guard bootstrap, let the router guard handle the redirect
  // so it preserves the original deep-link query path cleanly without racing.
  if (!wasInitialized) return

  const currentPath = router.currentRoute.value.path
  if (currentPath !== '/login' && currentPath !== '/setup') {
    const fullPath = router.currentRoute.value.fullPath
    void router.replace({
      path: '/login',
      query: fullPath && fullPath !== '/' ? { redirect: fullPath } : undefined,
    })
  }
}

onMounted(() => {
  window.addEventListener('auth:expired', handleAuthExpired)
})

onUnmounted(() => {
  window.removeEventListener('auth:expired', handleAuthExpired)
})
</script>

<template>
  <RouterView />
  <ConfirmDialogHost />
</template>
