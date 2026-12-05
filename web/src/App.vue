<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { RouterView, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth.store'
import { useWorkspaceStore } from '@/stores/workspace.store'
import { queryClient } from '@/app/providers/query-client'

const router = useRouter()
const authStore = useAuthStore()
const workspaceStore = useWorkspaceStore()

function handleAuthExpired() {
  authStore.clearAuth()
  workspaceStore.reset()
  queryClient.clear()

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
</template>
