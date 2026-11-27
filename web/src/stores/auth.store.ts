import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { CurrentUser } from '@/features/auth/types/auth.types'

export const useAuthStore = defineStore('auth', () => {
  // Thông tin người dùng hiện tại
  const user = ref<CurrentUser | null>(null)
  // Trạng thái đã cài đặt hệ thống hay chưa (null: chưa kiểm tra)
  const isInstalled = ref<boolean | null>(null)
  const requiresInstallToken = ref(false)
  // Đã hoàn tất lần kiểm tra session đầu tiên khi mở app chưa
  const isInitialized = ref(false)

  // Getter: Người dùng đã đăng nhập hay chưa
  const isAuthenticated = computed(() => user.value !== null)

  function setUser(newUser: CurrentUser | null) {
    user.value = newUser
    isInitialized.value = true
  }

  function setInstalled(status: boolean, requireToken = false) {
    isInstalled.value = status
    requiresInstallToken.value = requireToken
  }

  function clearAuth() {
    user.value = null
    isInitialized.value = true
  }

  return {
    user,
    isInstalled,
    requiresInstallToken,
    isInitialized,
    isAuthenticated,
    setUser,
    setInstalled,
    clearAuth,
  }
})
