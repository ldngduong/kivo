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
        path: 'today',
        name: 'today',
        component: () => import('@/features/agenda/views/TodayView.vue'),
        meta: {
          title: 'Hôm nay',
        },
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
        path: 'notes',
        name: 'notes',
        component: () => import('@/features/notes/views/NotesView.vue'),
        meta: {
          title: 'Ghi chú',
        },
      },
      {
        path: 'reminders',
        name: 'reminders',
        component: () => import('@/features/reminders/views/RemindersView.vue'),
        meta: {
          title: 'Nhắc nhở',
        },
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
