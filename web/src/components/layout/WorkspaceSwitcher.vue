<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ChevronsUpDown,
  Plus,
  Check,
  Trash2,
  Pencil,
  Loader2,
  Settings2,
  Layers,
} from 'lucide-vue-next'
import { useWorkspaceStore } from '@/stores/workspace.store'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { getApiErrorMessage } from '@/lib/api/api-error'

defineProps<{
  isCollapsed?: boolean
}>()

const { t } = useI18n()
const workspaceStore = useWorkspaceStore()
const { confirm, alert: showAlert } = useConfirmDialog()

const isTouchDevice =
  typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

// State cho Popover Combobox
const isOpen = ref(false)

// State cho Dialog tạo mới
const isCreateOpen = ref(false)
const newWorkspaceName = ref('')
const isCreating = ref(false)
const createError = ref('')

// State cho Dialog quản lý/chỉnh sửa
const isManageOpen = ref(false)
const editingWorkspaceId = ref('')
const editingWorkspaceOriginalName = ref('')
const editingWorkspaceName = ref('')
const isUpdating = ref(false)
const isDeleting = ref(false)
const manageError = ref('')

onMounted(async () => {
  if (!workspaceStore.isInitialized && !workspaceStore.isLoading) {
    await workspaceStore.fetchWorkspaces()
  }
})

function handleSelectWorkspace(wsId: string) {
  workspaceStore.switchWorkspace(wsId)
  isOpen.value = false
}

function handleOpenCreate() {
  isOpen.value = false
  newWorkspaceName.value = ''
  createError.value = ''
  isCreateOpen.value = true
}

async function handleCreateWorkspace() {
  if (!newWorkspaceName.value.trim() || isCreating.value) return
  createError.value = ''
  try {
    isCreating.value = true
    await workspaceStore.createWorkspace(newWorkspaceName.value.trim())
    newWorkspaceName.value = ''
    isCreateOpen.value = false
  } catch (err) {
    createError.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    isCreating.value = false
  }
}

function openManageDialog(id: string, name: string) {
  isOpen.value = false
  editingWorkspaceId.value = id
  editingWorkspaceOriginalName.value = name
  editingWorkspaceName.value = name
  manageError.value = ''
  isManageOpen.value = true
}

async function handleUpdateWorkspace() {
  if (!editingWorkspaceName.value.trim() || isUpdating.value || isDeleting.value) return
  manageError.value = ''
  try {
    isUpdating.value = true
    await workspaceStore.updateWorkspace(
      editingWorkspaceId.value,
      editingWorkspaceName.value.trim(),
    )
    isManageOpen.value = false
  } catch (err) {
    manageError.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    isUpdating.value = false
  }
}

async function handleDeleteWorkspace() {
  if (isDeleting.value || isUpdating.value) return
  if (workspaceStore.workspaces.length <= 1) {
    await showAlert({
      title: t('workspace.manageDialog.title'),
      description: t('workspace.manageDialog.deleteSingleError'),
    })
    return
  }
  const confirmed = await confirm({
    title: t('workspace.manageDialog.deleteButton'),
    description: t('workspace.manageDialog.deleteConfirm', {
      name: editingWorkspaceOriginalName.value,
    }),
    confirmLabel: t('common.delete'),
    variant: 'destructive',
  })
  if (!confirmed) return

  manageError.value = ''
  try {
    isDeleting.value = true
    await workspaceStore.deleteWorkspace(editingWorkspaceId.value)
    isManageOpen.value = false
  } catch (err) {
    manageError.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    isDeleting.value = false
  }
}
</script>

<template>
  <div class="px-2 py-1.5">
    <!-- Popover Combobox chọn Workspace -->
    <Popover v-model:open="isOpen">
      <PopoverTrigger as-child>
        <button
          type="button"
          role="combobox"
          :aria-expanded="isOpen"
          :aria-label="workspaceStore.currentWorkspace?.name || t('workspace.switcher.defaultTitle')"
          :title="workspaceStore.currentWorkspace?.name || t('workspace.switcher.defaultTitle')"
          class="w-full flex items-center gap-2 rounded-lg border border-border/40 bg-background/50 hover:bg-accent/60 p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring cursor-pointer"
          :class="isCollapsed ? 'justify-center' : 'justify-between'"
        >
          <!-- Khi thu nhỏ sidebar: hiển thị icon Layers trung tính -->
          <Layers v-if="isCollapsed" class="h-4 w-4 text-muted-foreground shrink-0" />

          <!-- Tên Workspace khi mở rộng -->
          <span v-else class="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">
            {{ workspaceStore.currentWorkspace?.name || t('workspace.switcher.defaultTitle') }}
          </span>

          <!-- Mũi tên Combobox khi mở rộng -->
          <ChevronsUpDown
            v-if="!isCollapsed"
            class="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-60"
          />
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        :side="isCollapsed ? 'right' : 'bottom'"
        class="w-60 max-w-[calc(100vw-2rem)] p-0 rounded-lg shadow-md"
      >
        <Command>
          <CommandInput
            :placeholder="t('workspace.switcher.searchPlaceholder')"
            :auto-focus="!isTouchDevice"
            class="h-8 text-xs"
          />

          <CommandList class="max-h-56 overflow-y-auto p-1">
            <CommandEmpty class="py-3 text-center text-xs text-muted-foreground">
              {{ t('workspace.switcher.empty') }}
            </CommandEmpty>

            <CommandGroup :heading="t('workspace.switcher.heading')">
              <CommandItem
                v-for="ws in workspaceStore.workspaces"
                :key="ws.id"
                :value="`${ws.name} ${ws.id}`"
                class="flex items-center justify-between text-xs px-2 py-1.5 rounded-md cursor-pointer"
                :class="ws.id === workspaceStore.currentWorkspaceId ? 'bg-primary/10 text-primary font-medium' : ''"
                @select="() => handleSelectWorkspace(ws.id)"
              >
                <span class="truncate">{{ ws.name }}</span>

                <div class="flex items-center gap-1 shrink-0 ml-2">
                  <button
                    type="button"
                    class="p-0.5 hover:bg-accent rounded text-muted-foreground hover:text-foreground opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
                    :title="t('workspace.switcher.manageTooltip')"
                    :aria-label="t('workspace.switcher.manageTooltip')"
                    @pointerdown.stop
                    @click.stop="openManageDialog(ws.id, ws.name)"
                  >
                    <Settings2 class="size-3.5" />
                  </button>
                  <Check
                    v-if="ws.id === workspaceStore.currentWorkspaceId"
                    class="size-3.5 text-primary ml-0.5"
                  />
                </div>
              </CommandItem>
            </CommandGroup>
          </CommandList>

          <CommandSeparator class="my-0" />

          <!-- Nút Tạo mới -->
          <div class="p-1">
            <button
              type="button"
              class="w-full flex items-center gap-2 text-xs text-primary font-medium px-2 py-1.5 rounded-md hover:bg-accent/60 transition-colors cursor-pointer"
              @click="handleOpenCreate"
            >
              <Plus class="h-3.5 w-3.5" />
              <span>{{ t('workspace.switcher.createButton') }}</span>
            </button>
          </div>
        </Command>
      </PopoverContent>
    </Popover>

    <!-- Dialog Tạo Workspace mới -->
    <Dialog v-model:open="isCreateOpen">
      <DialogContent class="sm:max-w-[400px] rounded-lg">
        <DialogHeader>
          <DialogTitle class="text-sm font-semibold">
            {{ t('workspace.createDialog.title') }}
          </DialogTitle>
          <DialogDescription class="text-xs">
            {{ t('workspace.createDialog.description') }}
          </DialogDescription>
        </DialogHeader>

        <form @submit.prevent="handleCreateWorkspace" class="space-y-4 py-2">
          <div class="space-y-1.5">
            <Label for="workspace-name" class="text-xs">
              {{ t('workspace.createDialog.nameLabel') }}
            </Label>
            <Input
              id="workspace-name"
              v-model="newWorkspaceName"
              :placeholder="t('workspace.createDialog.namePlaceholder')"
              maxlength="80"
              class="h-9 text-xs rounded-lg"
              autofocus
            />
          </div>

          <p v-if="createError" class="text-xs text-destructive">
            {{ createError }}
          </p>

          <DialogFooter class="flex-row items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="text-xs rounded-lg"
              @click="isCreateOpen = false"
            >
              {{ t('workspace.createDialog.cancel') }}
            </Button>
            <Button
              type="submit"
              size="sm"
              class="text-xs rounded-lg"
              :disabled="!newWorkspaceName.trim() || isCreating"
            >
              <Loader2 v-if="isCreating" class="h-3.5 w-3.5 animate-spin mr-1.5" />
              <span>{{ t('workspace.createDialog.submit') }}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    <!-- Dialog Quản lý / Đổi tên / Xóa Workspace -->
    <Dialog v-model:open="isManageOpen">
      <DialogContent class="sm:max-w-[400px] rounded-lg">
        <DialogHeader>
          <DialogTitle class="text-sm font-semibold">
            {{ t('workspace.manageDialog.title') }}
          </DialogTitle>
          <DialogDescription class="text-xs">
            {{ t('workspace.manageDialog.description') }}
          </DialogDescription>
        </DialogHeader>

        <form @submit.prevent="handleUpdateWorkspace" class="space-y-4 py-2">
          <div class="space-y-1.5">
            <Label for="edit-workspace-name" class="text-xs">
              {{ t('workspace.manageDialog.nameLabel') }}
            </Label>
            <Input
              id="edit-workspace-name"
              v-model="editingWorkspaceName"
              maxlength="80"
              class="h-9 text-xs rounded-lg"
            />
          </div>

          <p v-if="manageError" class="text-xs text-destructive">
            {{ manageError }}
          </p>

          <DialogFooter class="flex-row items-center justify-between sm:justify-between gap-2 pt-2">
            <!-- Nút xóa workspace -->
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="text-xs text-destructive hover:text-destructive hover:bg-destructive/10 rounded-lg gap-1.5"
              :disabled="workspaceStore.workspaces.length <= 1 || isDeleting || isUpdating"
              @click="handleDeleteWorkspace"
            >
              <Loader2 v-if="isDeleting" class="h-3.5 w-3.5 animate-spin" />
              <Trash2 v-else class="h-3.5 w-3.5" />
              <span>{{ t('workspace.manageDialog.deleteButton') }}</span>
            </Button>

            <div class="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="text-xs rounded-lg"
                @click="isManageOpen = false"
              >
                {{ t('workspace.manageDialog.cancel') }}
              </Button>
              <Button
                type="submit"
                size="sm"
                class="text-xs rounded-lg"
                :disabled="!editingWorkspaceName.trim() || isUpdating || isDeleting"
              >
                <Loader2 v-if="isUpdating" class="h-3.5 w-3.5 animate-spin mr-1.5" />
                <Pencil v-else class="h-3.5 w-3.5 mr-1.5" />
                <span>{{ t('workspace.manageDialog.saveButton') }}</span>
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </div>
</template>
