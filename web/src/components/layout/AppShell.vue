<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { RouterView } from 'vue-router'
import { onKeyStroke } from '@vueuse/core'
import AppSidebar from './AppSidebar.vue'
import AppHeader from './AppHeader.vue'
import QuickSearchDialog from '@/components/common/QuickSearchDialog.vue'
import { useUiStore } from '@/stores/ui.store'
import { useWorkspaceStore } from '@/stores/workspace.store'

const uiStore = useUiStore()
const workspaceStore = useWorkspaceStore()
const isMobileSidebarOpen = ref(false)

function handleMissingWorkspace() {
  workspaceStore.fetchWorkspaces()
}

onMounted(() => {
  window.addEventListener('workspace:missing', handleMissingWorkspace)
})

onUnmounted(() => {
  window.removeEventListener('workspace:missing', handleMissingWorkspace)
})

function toggleMobileSidebar() {
  isMobileSidebarOpen.value = !isMobileSidebarOpen.value
}

function closeMobileSidebar() {
  isMobileSidebarOpen.value = false
}

// Phím tắt toàn cục Ctrl+K (Windows/Linux) hoặc Cmd+K (macOS) để bật/tắt Quick Search
onKeyStroke(['k', 'K'], (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
    e.preventDefault()
    uiStore.toggleQuickSearch()
  }
})
</script>

<template>
  <div class="h-screen w-screen flex overflow-hidden bg-background text-foreground">
    <!-- Desktop Sidebar (luôn hiển thị trên màn hình md trở lên) -->
    <div class="hidden md:flex">
      <AppSidebar />
    </div>

    <!-- Mobile Sidebar Drawer (kèm backdrop mờ) -->
    <div
      v-if="isMobileSidebarOpen"
      class="fixed inset-0 z-50 flex md:hidden"
      role="dialog"
      aria-modal="true"
    >
      <!-- Backdrop -->
      <div
        class="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
        @click="closeMobileSidebar"
      />
      <!-- Sidebar Panel trượt ra từ bên trái -->
      <div class="relative flex-1 flex flex-col max-w-xs w-full bg-card shadow-2xl z-10">
        <AppSidebar @click="closeMobileSidebar" />
      </div>
    </div>

    <!-- Cột chính: Header + Vùng nội dung các trang -->
    <div class="flex-1 flex flex-col min-w-0 overflow-hidden">
      <AppHeader @toggle-sidebar="toggleMobileSidebar" />

      <!-- Nội dung từng trang (Dashboard, Tasks, Bookmarks, Reminders, Settings) -->
      <main class="flex-1 overflow-y-auto p-4">
        <RouterView />
      </main>
    </div>

    <!-- Quick Search Command Palette Dialog -->
    <QuickSearchDialog v-model:open="uiStore.isQuickSearchOpen" />
  </div>
</template>
