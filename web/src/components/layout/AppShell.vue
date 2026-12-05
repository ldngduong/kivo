<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { onKeyStroke } from '@vueuse/core'
import AppSidebar from './AppSidebar.vue'
import AppHeader from './AppHeader.vue'
import QuickSearchDialog from '@/components/common/QuickSearchDialog.vue'
import QuickCaptureDrawer from '@/features/inbox/components/QuickCaptureDrawer.vue'
import { useRealtimeSync } from '@/composables/useRealtimeSync'
import { useUiStore } from '@/stores/ui.store'
import { useWorkspaceStore } from '@/stores/workspace.store'

const { t } = useI18n()
const route = useRoute()
const uiStore = useUiStore()
const workspaceStore = useWorkspaceStore()
const isMobileSidebarOpen = ref(false)

useRealtimeSync()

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

watch(
  () => route.fullPath,
  () => {
    closeMobileSidebar()
  },
)

onKeyStroke('Escape', () => {
  if (!isMobileSidebarOpen.value) return
  // Nhường Escape cho Dialog/AlertDialog/Popover đang mở phía trên sidebar
  const hasOverlayModal = document.querySelector(
    '[data-slot="dialog-content"], [data-slot="alert-dialog-content"], [data-slot="popover-content"]',
  )
  if (!hasOverlayModal) {
    closeMobileSidebar()
  }
})

// Phím tắt toàn cục Ctrl+K (Windows/Linux) hoặc Cmd+K (macOS) để bật/tắt Quick Search
onKeyStroke(['k', 'K'], (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
    e.preventDefault()
    uiStore.toggleQuickSearch()
  }
})

// Phím tắt toàn cục Alt+N mở Hộp thư ghi nhanh (Quick-Capture Inbox)
onKeyStroke(['n', 'N'], (e) => {
  if (e.altKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault()
    uiStore.toggleInbox()
  }
})
</script>

<template>
  <div class="h-dvh w-full flex overflow-hidden bg-background text-foreground">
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
      :aria-label="t('nav.menu')"
    >
      <!-- Backdrop -->
      <div
        class="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
        @click="closeMobileSidebar"
      />
      <!-- Sidebar Panel trượt ra từ bên trái -->
      <div class="relative flex-1 flex flex-col max-w-[85vw] sm:max-w-xs w-full bg-card shadow-2xl z-10">
        <AppSidebar :mobile="true" @navigate="closeMobileSidebar" />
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

    <!-- Quick Capture Inbox Drawer -->
    <QuickCaptureDrawer v-model:open="uiStore.isInboxOpen" />
  </div>
</template>
