<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  CalendarDays,
  CheckSquare,
  Bookmark,
  FileText,
  Bell,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-vue-next'
import { useUiStore } from '@/stores/ui.store'
import WorkspaceSwitcher from './WorkspaceSwitcher.vue'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { Button } from '@/components/ui/button'

const props = defineProps<{
  mobile?: boolean
}>()

const emit = defineEmits<{
  navigate: []
}>()

const route = useRoute()
const uiStore = useUiStore()
const { t } = useI18n()

const isCollapsed = computed(() => !props.mobile && uiStore.isSidebarCollapsed)

const navItems = computed(() => [
  {
    name: t('nav.today'),
    path: '/today',
    icon: CalendarDays,
  },
  {
    name: t('nav.tasks'),
    path: '/tasks',
    icon: CheckSquare,
  },
  {
    name: t('nav.bookmarks'),
    path: '/bookmarks',
    icon: Bookmark,
  },
  {
    name: t('nav.notes'),
    path: '/notes',
    icon: FileText,
  },
  {
    name: t('nav.reminders'),
    path: '/reminders',
    icon: Bell,
  },
  {
    name: t('nav.settings'),
    path: '/settings',
    icon: Settings,
  },
])

function isCurrentRoute(path: string) {
  return route.path.startsWith(path)
}
</script>

<template>
  <TooltipProvider :delay-duration="150">
    <aside
      class="h-full border-r border-border/40 bg-card/40 backdrop-blur-sm flex flex-col flex-shrink-0 select-none transition-all duration-300 ease-in-out"
      :class="mobile ? 'w-full' : isCollapsed ? 'w-[68px]' : 'w-64'"
    >
      <!-- Header Sidebar: Logo 'kivo.' + Nút thu nhỏ/mở rộng -->
      <div
        class="border-b border-border/30 flex items-center transition-all duration-300"
        :class="isCollapsed ? 'p-3 flex-col gap-2 justify-center' : 'p-5 justify-between'"
      >
        <!-- Logo kivo. (vẫn giữ chữ kivo dù thu nhỏ hay mở rộng) -->
        <span
          class="font-bold tracking-tight text-foreground transition-all duration-300"
          :class="isCollapsed ? 'text-sm font-semibold' : 'text-2xl'"
        >
          kivo.
        </span>

        <!-- Nút đóng trên Mobile Drawer -->
        <Button
          v-if="mobile"
          type="button"
          variant="ghost"
          size="icon"
          class="h-7 w-7 text-muted-foreground hover:text-foreground"
          :title="t('common.cancel')"
          :aria-label="t('common.cancel')"
          @click="emit('navigate')"
        >
          <X class="h-4 w-4" />
        </Button>

        <!-- Nút Toggle thu nhỏ / mở rộng Sidebar -->
        <Button
          v-else
          type="button"
          variant="ghost"
          size="icon"
          class="h-7 w-7 text-muted-foreground hover:text-foreground"
          :title="isCollapsed ? t('nav.expand') : t('nav.collapse')"
          :aria-label="isCollapsed ? t('nav.expand') : t('nav.collapse')"
          @click="uiStore.toggleSidebar()"
        >
          <PanelLeftOpen v-if="isCollapsed" class="h-4 w-4" />
          <PanelLeftClose v-else class="h-4 w-4" />
          <span class="sr-only">{{ isCollapsed ? t('nav.expand') : t('nav.collapse') }}</span>
        </Button>
      </div>

      <!-- Workspace Switcher -->
      <WorkspaceSwitcher :is-collapsed="isCollapsed" />

      <!-- Navigation List -->
      <nav class="flex-1 space-y-1.5 overflow-y-auto" :class="isCollapsed ? 'p-2' : 'p-4'">
        <template v-for="item in navItems" :key="item.path">
          <!-- Khi thu nhỏ: Dùng Tooltip hiển thị tên khi rê chuột vào icon -->
          <Tooltip v-if="isCollapsed">
            <TooltipTrigger as-child>
              <RouterLink
                :to="item.path"
                class="flex items-center justify-center h-10 w-full rounded-md text-sm font-medium transition-colors"
                :class="[
                  isCurrentRoute(item.path)
                    ? 'bg-primary/10 text-primary font-semibold'
                    : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
                ]"
                @click="emit('navigate')"
              >
                <component
                  :is="item.icon"
                  class="h-4 w-4 flex-shrink-0"
                  :class="isCurrentRoute(item.path) ? 'text-primary' : 'text-muted-foreground'"
                />
                <span class="sr-only">{{ item.name }}</span>
              </RouterLink>
            </TooltipTrigger>
            <TooltipContent side="right" class="text-xs font-medium">
              {{ item.name }}
            </TooltipContent>
          </Tooltip>

          <!-- Khi mở rộng: Hiển thị Icon + Text đầy đủ -->
          <RouterLink
            v-else
            :to="item.path"
            class="flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors"
            :class="[
              isCurrentRoute(item.path)
                ? 'bg-primary/10 text-primary font-semibold'
                : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
            ]"
            @click="emit('navigate')"
          >
            <component
              :is="item.icon"
              class="h-4 w-4 flex-shrink-0"
              :class="isCurrentRoute(item.path) ? 'text-primary' : 'text-muted-foreground'"
            />
            <span class="truncate">{{ item.name }}</span>
          </RouterLink>
        </template>
      </nav>
    </aside>
  </TooltipProvider>
</template>
