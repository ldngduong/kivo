import type { RouteRecordRaw } from 'vue-router'

export const routes: RouteRecordRaw[] = [
  // Tuyến đường xác thực / cài đặt (Không có Sidebar / Header)
  {
    path: '/setup',
    name: 'setup',
    component: () => import('@/features/auth/views/SetupView.vue'),
    meta: {
      requiresGuest: true,
      requiresNotInstalled: true,
      title: 'Cài đặt hệ thống',
    },
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/features/auth/views/LoginView.vue'),
    meta: {
      requiresGuest: true,
      title: 'Đăng nhập',
    },
  },

  // Không gian làm việc chính (Được bọc trong AppShell Layout: Sidebar + Header)
  {
    path: '/',
    component: () => import('@/components/layout/AppShell.vue'),
    meta: {
      requiresAuth: true,
    },
    children: [
      {
        path: '',
        redirect: '/tasks',
      },
      {
        path: 'dashboard',
        redirect: '/tasks',
      },
      {
        path: 'tasks',
        name: 'tasks',
        component: () => import('@/features/tasks/views/TasksView.vue'),
        meta: {
          title: 'Bảng công việc',
        },
      },
      {
        path: 'bookmarks',
        name: 'bookmarks',
        component: () => import('@/features/bookmarks/views/BookmarksView.vue'),
        meta: {
          title: 'Dấu trang',
        },
      },
      {
        path: 'reminders',
        name: 'reminders',
        redirect: '/settings',
      },
      {
        path: 'settings',
        name: 'settings',
        component: () => import('@/features/settings/views/SettingsView.vue'),
        meta: {
          title: 'Cài đặt',
        },
      },
    ],
  },

  // 404 Fallback
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    redirect: '/',
  },
]
