<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  Menu,
  Search,
  Inbox,
  LogOut,
  Settings as SettingsIcon,
  Sun,
  Moon,
  Languages,
} from 'lucide-vue-next'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'

import { useAuthStore } from '@/stores/auth.store'
import { useUiStore } from '@/stores/ui.store'
import { useWorkspaceStore } from '@/stores/workspace.store'
import { queryClient } from '@/app/providers/query-client'
import { logoutApi } from '@/features/auth/api/auth.api'

defineEmits<{
  toggleSidebar: []
}>()

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const uiStore = useUiStore()
const workspaceStore = useWorkspaceStore()
const { t, locale } = useI18n()

// Đảm bảo locale của vue-i18n đồng bộ với uiStore
locale.value = uiStore.currentLocale

function switchLanguage(lang: 'vi' | 'en') {
  locale.value = lang
  uiStore.changeLocale(lang)
}

const isMac =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)

const pageTitle = computed(() => {
  const routeName = route.name as string
  if (routeName === 'today') return t('nav.today')
  if (routeName === 'tasks') return t('nav.tasks')
  if (routeName === 'bookmarks') return t('nav.bookmarks')
  if (routeName === 'reminders') return t('nav.reminders')
  if (routeName === 'notes') return t('nav.notes')
  if (routeName === 'settings') return t('nav.settings')
  return (route.meta.title as string) || t('common.workspace')
})

const initials = computed(() => {
  const name = authStore.user?.displayName || authStore.user?.email || 'User'
  const parts = name.trim().split(/\s+/)
  if (parts.length >= 2) {
    const first = parts[0]?.[0] ?? ''
    const second = parts[1]?.[0] ?? ''
    return (first + second).toUpperCase()
  }
  return name.slice(0, 2).toUpperCase()
})

async function handleLogout() {
  try {
    await logoutApi()
  } catch {
    // ignore network error on logout
  } finally {
    authStore.clearAuth()
    workspaceStore.reset()
    uiStore.isQuickSearchOpen = false
    uiStore.isInboxOpen = false
    queryClient.clear()
    await router.replace('/login')
  }
}
</script>

<template>
  <header class="h-14 px-3 sm:px-6 flex items-center justify-between gap-2 shrink-0 select-none">
    <!-- Bên trái: Nút toggle mobile & Tiêu đề trang -->
    <div class="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="md:hidden h-8 w-8 text-muted-foreground shrink-0"
        :aria-label="t('nav.menu')"
        @click="$emit('toggleSidebar')"
      >
        <Menu class="h-4 w-4" />
        <span class="sr-only">{{ t('nav.menu') }}</span>
      </Button>
      <h1 class="text-base sm:text-xl font-semibold tracking-tight text-foreground truncate">
        {{ pageTitle }}
      </h1>
    </div>

    <!-- Bên phải: Tìm kiếm, Chuyển ngôn ngữ, Dark/Light mode, User Profile -->
    <div class="flex items-center gap-1.5 sm:gap-3 shrink-0">
      <!-- Nút Quick Capture Inbox (Alt+N) -->
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 text-muted-foreground hover:text-foreground"
        :title="`${t('inbox.title')} (Alt+N)`"
        :aria-label="t('inbox.title')"
        @click="uiStore.toggleInbox()"
      >
        <Inbox class="h-4 w-4" />
        <span class="sr-only">{{ t('inbox.title') }}</span>
      </Button>

      <!-- Nút Search trên mobile -->
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="sm:hidden h-8 w-8 text-muted-foreground"
        :aria-label="t('common.search')"
        @click="uiStore.openQuickSearch"
      >
        <Search class="h-4 w-4" />
        <span class="sr-only">{{ t('common.search') }}</span>
      </Button>

      <!-- Nút Search nhanh (Ctrl+K / ⌘K) trên desktop -->
      <button
        type="button"
        class="hidden sm:flex items-center gap-2 h-8 px-3 rounded-md border border-border/50 bg-muted/40 hover:bg-muted/70 text-xs text-muted-foreground transition-colors cursor-pointer"
        @click="uiStore.openQuickSearch"
      >
        <Search class="h-3.5 w-3.5 text-muted-foreground/70" />
        <span>{{ t('common.search') }}</span>
        <kbd class="pointer-events-none ml-2 inline-flex h-4 select-none items-center gap-0.5 rounded border border-border/60 bg-background px-1.5 text-[10px] font-sans font-medium text-muted-foreground">
          {{ isMac ? '⌘K' : 'Ctrl K' }}
        </kbd>
      </button>

      <!-- Nút chuyển ngôn ngữ Tiếng Việt / Tiếng Anh -->
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            :aria-label="t('nav.switchLanguage')"
            class="h-8 px-2 text-xs font-semibold gap-1 text-muted-foreground hover:text-foreground"
          >
            <Languages class="h-3.5 w-3.5" />
            <span class="uppercase">{{ uiStore.currentLocale }}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" class="min-w-[130px]">
          <DropdownMenuItem
            class="cursor-pointer text-xs"
            :class="{ 'font-semibold text-primary': uiStore.currentLocale === 'vi' }"
            @click="switchLanguage('vi')"
          >
            🇻🇳 Tiếng Việt
          </DropdownMenuItem>
          <DropdownMenuItem
            class="cursor-pointer text-xs"
            :class="{ 'font-semibold text-primary': uiStore.currentLocale === 'en' }"
            @click="switchLanguage('en')"
          >
            🇺🇸 English
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <!-- Nút chuyển Dark / Light Mode -->
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 text-muted-foreground hover:text-foreground"
        :title="uiStore.isDark ? t('theme.light') : t('theme.dark')"
        :aria-label="uiStore.isDark ? t('theme.light') : t('theme.dark')"
        @click="uiStore.toggleDark()"
      >
        <Sun v-if="uiStore.isDark" class="h-4 w-4 text-amber-400 transition-transform rotate-0 scale-100" />
        <Moon v-else class="h-4 w-4 transition-transform rotate-0 scale-100" />
        <span class="sr-only">{{ uiStore.isDark ? t('theme.light') : t('theme.dark') }}</span>
      </Button>

      <!-- User Dropdown Menu -->
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <button
            type="button"
            :aria-label="t('auth.accountSettings')"
            class="flex items-center gap-2.5 p-0.5 rounded-full hover:ring-2 hover:ring-muted transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <Avatar class="h-8 w-8 border border-border/40">
              <AvatarFallback class="bg-primary/10 text-primary text-xs font-semibold">
                {{ initials }}
              </AvatarFallback>
            </Avatar>
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" class="w-56 mt-1">
          <DropdownMenuLabel class="font-normal">
            <div class="flex flex-col space-y-1">
              <p class="text-sm font-medium leading-none text-foreground truncate">
                {{ authStore.user?.displayName || t('common.owner') }}
              </p>
              <p class="text-xs leading-none text-muted-foreground truncate">
                {{ authStore.user?.email }}
              </p>
            </div>
          </DropdownMenuLabel>

          <DropdownMenuSeparator />

          <DropdownMenuItem class="cursor-pointer text-xs" @click="router.push('/settings')">
            <SettingsIcon class="mr-2 h-4 w-4" />
            <span>{{ t('auth.accountSettings') }}</span>
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          <DropdownMenuItem class="cursor-pointer text-xs text-destructive focus:text-destructive" @click="handleLogout">
            <LogOut class="mr-2 h-4 w-4" />
            <span>{{ t('auth.logout') }}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  </header>
</template>
