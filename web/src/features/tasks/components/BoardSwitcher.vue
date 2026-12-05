<script setup lang="ts">
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ChevronsUpDown,
  Plus,
  Check,
  Trash2,
  Pencil,
  Loader2,
  Settings2,
  KanbanSquare,
} from 'lucide-vue-next'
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
import { useCreateBoard, useDeleteBoard, useUpdateBoard } from '../mutations/task.mutations'
import { getApiErrorMessage } from '@/lib/api/api-error'
import type { BoardDto } from '../types/task.types'

const props = defineProps<{
  boards: BoardDto[]
  activeBoardId: string
}>()

const emit = defineEmits<{
  select: [boardId: string]
}>()

const { t } = useI18n()
const { confirm, alert: showAlert } = useConfirmDialog()

const createMutation = useCreateBoard()
const updateMutation = useUpdateBoard()
const deleteMutation = useDeleteBoard()

const isTouchDevice =
  typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

const isOpen = ref(false)

// State tạo bảng mới
const isCreateOpen = ref(false)
const newBoardName = ref('')
const createError = ref('')

// State quản lý / đổi tên / xóa bảng
const isManageOpen = ref(false)
const editingBoardId = ref('')
const editingBoardOriginalName = ref('')
const editingBoardName = ref('')
const manageError = ref('')

const activeBoard = computed(
  () => props.boards.find((b) => b.id === props.activeBoardId) || props.boards[0] || null,
)

function handleSelectBoard(boardId: string) {
  emit('select', boardId)
  isOpen.value = false
}

function handleOpenCreate() {
  isOpen.value = false
  newBoardName.value = ''
  createError.value = ''
  isCreateOpen.value = true
}

async function handleCreateBoard() {
  const name = newBoardName.value.trim()
  if (!name || createMutation.isPending.value) return
  createError.value = ''
  try {
    const created = await createMutation.mutateAsync({ name })
    newBoardName.value = ''
    isCreateOpen.value = false
    emit('select', created.id)
  } catch (err) {
    createError.value = getApiErrorMessage(err, t('common.error'))
  }
}

function openManageDialog(board: BoardDto) {
  isOpen.value = false
  editingBoardId.value = board.id
  editingBoardOriginalName.value = board.name
  editingBoardName.value = board.name
  manageError.value = ''
  isManageOpen.value = true
}

async function handleUpdateBoard() {
  const name = editingBoardName.value.trim()
  if (!name || updateMutation.isPending.value || deleteMutation.isPending.value) return
  manageError.value = ''
  try {
    await updateMutation.mutateAsync({ id: editingBoardId.value, input: { name } })
    isManageOpen.value = false
  } catch (err) {
    manageError.value = getApiErrorMessage(err, t('common.error'))
  }
}

async function handleDeleteBoard() {
  if (deleteMutation.isPending.value || updateMutation.isPending.value) return
  if (props.boards.length <= 1) {
    await showAlert({
      title: t('tasks.boards.title'),
      description: t('tasks.boards.cannotDeleteLast'),
    })
    return
  }

  const confirmed = await confirm({
    title: t('tasks.boards.deleteTitle'),
    description: t('tasks.boards.deleteConfirm', { name: editingBoardOriginalName.value }),
    confirmLabel: t('common.delete'),
    variant: 'destructive',
  })
  if (!confirmed) return

  manageError.value = ''
  try {
    const deletedId = editingBoardId.value
    await deleteMutation.mutateAsync(deletedId)
    isManageOpen.value = false
    if (props.activeBoardId === deletedId) {
      const next = props.boards.find((b) => b.id !== deletedId)
      if (next) emit('select', next.id)
    }
  } catch (err) {
    manageError.value = getApiErrorMessage(err, t('common.error'))
  }
}

defineExpose({ openCreate: handleOpenCreate })
</script>

<template>
  <div class="inline-flex items-center">
    <Popover v-model:open="isOpen">
      <PopoverTrigger as-child>
        <button
          type="button"
          role="combobox"
          :aria-expanded="isOpen"
          :aria-label="t('tasks.boards.switcherLabel')"
          class="h-9 min-w-[155px] max-w-[230px] flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-background hover:bg-accent/60 px-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring cursor-pointer"
        >
          <span class="flex items-center gap-1.5 min-w-0 flex-1">
            <KanbanSquare class="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            <span class="truncate text-xs font-semibold text-foreground">
              {{ activeBoard?.name || t('tasks.boards.createTitle') }}
            </span>
          </span>
          <ChevronsUpDown class="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-60" />
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        side="bottom"
        class="w-64 max-w-[calc(100vw-2rem)] p-0 rounded-lg shadow-md"
      >
        <Command>
          <CommandInput
            :placeholder="t('tasks.boards.searchPlaceholder')"
            :auto-focus="!isTouchDevice"
            class="h-8 text-xs"
          />

          <CommandList class="max-h-56 overflow-y-auto p-1">
            <CommandEmpty class="py-3 text-center text-xs text-muted-foreground">
              {{ t('tasks.boards.emptySearch') }}
            </CommandEmpty>

            <CommandGroup :heading="t('tasks.boards.listTitle')">
              <CommandItem
                v-for="board in boards"
                :key="board.id"
                :value="`${board.name} ${board.id}`"
                class="flex items-center justify-between text-xs px-2 py-1.5 rounded-md cursor-pointer"
                :class="board.id === activeBoard?.id ? 'bg-primary/10 text-primary font-medium' : ''"
                @select="() => handleSelectBoard(board.id)"
              >
                <div class="flex items-center gap-1.5 min-w-0 flex-1">
                  <span class="truncate">{{ board.name }}</span>
                  <span class="text-[10px] text-muted-foreground shrink-0">
                    ({{ board.columns.length }})
                  </span>
                </div>

                <div class="flex items-center gap-1 shrink-0 ml-2">
                  <button
                    type="button"
                    class="p-0.5 hover:bg-accent rounded text-muted-foreground hover:text-foreground opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
                    :title="t('tasks.boards.manageTooltip')"
                    :aria-label="t('tasks.boards.manageTooltip')"
                    @pointerdown.stop
                    @click.stop="openManageDialog(board)"
                  >
                    <Settings2 class="size-3.5" />
                  </button>
                  <Check
                    v-if="board.id === activeBoard?.id"
                    class="size-3.5 text-primary ml-0.5"
                  />
                </div>
              </CommandItem>
            </CommandGroup>
          </CommandList>

          <CommandSeparator class="my-0" />

          <!-- Nút tạo bảng mới trực tiếp trong Combobox -->
          <div class="p-1">
            <button
              type="button"
              class="w-full flex items-center gap-2 text-xs text-primary font-medium px-2 py-1.5 rounded-md hover:bg-accent/60 transition-colors cursor-pointer"
              @click="handleOpenCreate"
            >
              <Plus class="h-3.5 w-3.5" />
              <span>{{ t('tasks.boards.createTitle') }}</span>
            </button>
          </div>
        </Command>
      </PopoverContent>
    </Popover>

    <!-- Dialog Tạo bảng mới -->
    <Dialog v-model:open="isCreateOpen">
      <DialogContent class="sm:max-w-[400px] rounded-lg">
        <DialogHeader>
          <DialogTitle class="text-sm font-semibold">
            {{ t('tasks.boards.createTitle') }}
          </DialogTitle>
          <DialogDescription class="text-xs">
            {{ t('tasks.boards.description') }}
          </DialogDescription>
        </DialogHeader>

        <form class="space-y-4 py-2" @submit.prevent="handleCreateBoard">
          <div class="space-y-1.5">
            <Label for="create-board-name" class="text-xs">
              {{ t('tasks.boards.nameLabel') }}
            </Label>
            <Input
              id="create-board-name"
              v-model="newBoardName"
              :placeholder="t('tasks.boards.namePlaceholder')"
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
              {{ t('common.cancel') }}
            </Button>
            <Button
              type="submit"
              size="sm"
              class="text-xs rounded-lg"
              :disabled="!newBoardName.trim() || createMutation.isPending.value"
            >
              <Loader2 v-if="createMutation.isPending.value" class="h-3.5 w-3.5 animate-spin mr-1.5" />
              <span>{{ t('common.create') }}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    <!-- Dialog Quản lý / Đổi tên / Xóa bảng -->
    <Dialog v-model:open="isManageOpen">
      <DialogContent class="sm:max-w-[400px] rounded-lg">
        <DialogHeader>
          <DialogTitle class="text-sm font-semibold">
            {{ t('tasks.boards.title') }}
          </DialogTitle>
          <DialogDescription class="text-xs">
            {{ t('tasks.boards.description') }}
          </DialogDescription>
        </DialogHeader>

        <form class="space-y-4 py-2" @submit.prevent="handleUpdateBoard">
          <div class="space-y-1.5">
            <Label for="edit-board-name" class="text-xs">
              {{ t('tasks.boards.nameLabel') }}
            </Label>
            <Input
              id="edit-board-name"
              v-model="editingBoardName"
              maxlength="80"
              class="h-9 text-xs rounded-lg"
            />
          </div>

          <p v-if="manageError" class="text-xs text-destructive">
            {{ manageError }}
          </p>

          <DialogFooter class="flex-row items-center justify-between sm:justify-between gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="text-xs text-destructive hover:text-destructive hover:bg-destructive/10 rounded-lg gap-1.5"
              :disabled="boards.length <= 1 || deleteMutation.isPending.value || updateMutation.isPending.value"
              @click="handleDeleteBoard"
            >
              <Loader2 v-if="deleteMutation.isPending.value" class="h-3.5 w-3.5 animate-spin" />
              <Trash2 v-else class="h-3.5 w-3.5" />
              <span>{{ t('common.delete') }}</span>
            </Button>

            <div class="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="text-xs rounded-lg"
                @click="isManageOpen = false"
              >
                {{ t('common.cancel') }}
              </Button>
              <Button
                type="submit"
                size="sm"
                class="text-xs rounded-lg"
                :disabled="!editingBoardName.trim() || updateMutation.isPending.value || deleteMutation.isPending.value"
              >
                <Loader2 v-if="updateMutation.isPending.value" class="h-3.5 w-3.5 animate-spin mr-1.5" />
                <Pencil v-else class="h-3.5 w-3.5 mr-1.5" />
                <span>{{ t('common.save') }}</span>
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </div>
</template>
