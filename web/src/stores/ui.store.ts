import { ref } from 'vue'
import { defineStore } from 'pinia'
import { useStorage, useDark, useToggle } from '@vueuse/core'
import { i18n } from '@/lib/i18n'

export const useUiStore = defineStore('ui', () => {
  // Trạng thái thu nhỏ Sidebar (Lưu vào localStorage để F5 không bị mất)
  const isSidebarCollapsed = useStorage('kivo-sidebar-collapsed', false)

  // Trạng thái Quick Search Dialog (Command Palette)
  const isQuickSearchOpen = ref(false)
  const isInboxOpen = ref(false)

  // Quản lý Dark/Light mode qua VueUse (Tự động thêm/bỏ class 'dark' trên thẻ <html>)
  const isDark = useDark({
    selector: 'html',
    attribute: 'class',
    valueDark: 'dark',
    valueLight: '',
  })
  const toggleDark = useToggle(isDark)

  // Ngôn ngữ hiện tại
  const currentLocale = useStorage<'vi' | 'en'>('kivo-locale', 'vi')

  function syncDocumentLang(lang: 'vi' | 'en') {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang
    }
  }

  // Đồng bộ i18n global ngay khi khởi tạo
  if (i18n.global.locale) {
    if ('value' in i18n.global.locale) {
      i18n.global.locale.value = currentLocale.value
    } else {
      (i18n.global.locale as any) = currentLocale.value
    }
  }
  syncDocumentLang(currentLocale.value)

  function toggleSidebar() {
    isSidebarCollapsed.value = !isSidebarCollapsed.value
  }

  function openQuickSearch() {
    isQuickSearchOpen.value = true
  }

  function closeQuickSearch() {
    isQuickSearchOpen.value = false
  }

  function toggleQuickSearch() {
    isQuickSearchOpen.value = !isQuickSearchOpen.value
  }

  function openInbox() {
    isInboxOpen.value = true
  }

  function toggleInbox() {
    isInboxOpen.value = !isInboxOpen.value
  }

  function changeLocale(newLocale: 'vi' | 'en') {
    currentLocale.value = newLocale
    if (typeof window !== 'undefined') {
      localStorage.setItem('kivo-locale', newLocale)
    }
    syncDocumentLang(newLocale)
    if (i18n.global.locale) {
      if ('value' in i18n.global.locale) {
        i18n.global.locale.value = newLocale
      } else {
        (i18n.global.locale as any) = newLocale
      }
    }
  }

  return {
    isSidebarCollapsed,
    isQuickSearchOpen,
    isInboxOpen,
    isDark,
    currentLocale,
    toggleSidebar,
    openQuickSearch,
    closeQuickSearch,
    toggleQuickSearch,
    openInbox,
    toggleInbox,
    toggleDark,
    changeLocale,
  }
})
