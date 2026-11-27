import type { Router } from 'vue-router'
import { useAuthStore } from '@/stores/auth.store'
import { getCurrentUser, getSetupStatus } from '@/features/auth/api/auth.api'

export function setupRouteGuards(router: Router) {
  router.beforeEach(async (to) => {
    const authStore = useAuthStore()

    // 1. Kiểm tra trạng thái hệ thống đã cài đặt hay chưa (chỉ gọi 1 lần đầu)
    if (authStore.isInstalled === null) {
      try {
        const { installed, requiresInstallToken } = await getSetupStatus()
        authStore.setInstalled(installed, Boolean(requiresInstallToken))
      } catch (err) {
        console.error('Không thể kiểm tra setup-status:', err)
        // Mặc định coi là đã cài đặt để không chặn nhầm
        authStore.setInstalled(true)
      }
    }

    // Nếu chưa cài đặt, bắt buộc phải ở trang /setup
    if (authStore.isInstalled === false) {
      if (to.path !== '/setup') {
        return { path: '/setup' }
      }
      return true
    }

    // Nếu đã cài đặt mà cố vào lại /setup -> đẩy về /login
    if (to.path === '/setup') {
      return { path: '/login' }
    }

    // 2. Khôi phục session người dùng (/auth/me) lần đầu tiên khi mở app
    if (!authStore.isInitialized) {
      try {
        const currentUser = await getCurrentUser()
        authStore.setUser(currentUser)
      } catch {
        authStore.clearAuth()
      }
    }

    // 3. Phân quyền theo route (quét cả route cha và con)
    const requiresAuth = to.matched.some((record) => record.meta.requiresAuth)
    const requiresGuest = to.matched.some((record) => record.meta.requiresGuest)

    // Route yêu cầu đăng nhập nhưng chưa có session
    if (requiresAuth && !authStore.isAuthenticated) {
      return {
        path: '/login',
        query: { redirect: to.fullPath !== '/' ? to.fullPath : undefined },
      }
    }

    // Route dành cho khách (login) nhưng người dùng đã đăng nhập rồi
    if (requiresGuest && authStore.isAuthenticated) {
      return { path: '/' }
    }

    return true
  })
}
