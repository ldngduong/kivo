<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Plus, Trash2, Pencil, Check, X, Loader2, KanbanSquare } from 'lucide-vue-next'
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
  open: boolean
  boards: BoardDto[]
  activeBoardId: string
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  select: [boardId: string]
}>()

const { t } = useI18n()
const { confirm } = useConfirmDialog()

const createMutation = useCreateBoard()
const updateMutation = useUpdateBoard()
const deleteMutation = useDeleteBoard()

const newBoardName = ref('')
const editingId = ref<string | null>(null)
const editingName = ref('')
const errorMessage = ref('')

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      newBoardName.value = ''
      editingId.value = null
      editingName.value = ''
      errorMessage.value = ''
    }
  },
)

async function handleCreate() {
  const name = newBoardName.value.trim()
  if (!name || createMutation.isPending.value) return
  errorMessage.value = ''
  try {
    const created = await createMutation.mutateAsync({ name })
    newBoardName.value = ''
    emit('select', created.id)
  } catch (err) {
    errorMessage.value = getApiErrorMessage(err, t('common.error'))
  }
}

function startEdit(board: BoardDto) {
  editingId.value = board.id
  editingName.value = board.name
  errorMessage.value = ''
}

function cancelEdit() {
  editingId.value = null
  editingName.value = ''
}

async function saveEdit(id: string) {
  const name = editingName.value.trim()
  if (!name || updateMutation.isPending.value) return
  errorMessage.value = ''
  try {
    await updateMutation.mutateAsync({ id, input: { name } })
    editingId.value = null
  } catch (err) {
    errorMessage.value = getApiErrorMessage(err, t('common.error'))
  }
}

async function handleDelete(board: BoardDto) {
  if (deleteMutation.isPending.value) return
  if (props.boards.length <= 1) {
    errorMessage.value = t('tasks.boards.cannotDeleteLast')
    return
  }
  const confirmed = await confirm({
    title: t('tasks.boards.deleteTitle'),
    description: t('tasks.boards.deleteConfirm', { name: board.name }),
    confirmLabel: t('common.delete'),
    variant: 'destructive',
  })
  if (!confirmed) return
  errorMessage.value = ''
  try {
    await deleteMutation.mutateAsync(board.id)
    if (props.activeBoardId === board.id) {
      const next = props.boards.find((b) => b.id !== board.id)
      if (next) emit('select', next.id)
    }
  } catch (err) {
    errorMessage.value = getApiErrorMessage(err, t('common.error'))
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="(val) => emit('update:open', val)">
    <DialogContent class="sm:max-w-[440px] max-h-[88dvh] overflow-y-auto rounded-lg">
      <DialogHeader>
        <DialogTitle class="text-sm font-semibold flex items-center gap-2">
          <KanbanSquare class="h-4 w-4 text-primary" />
          <span>{{ t('tasks.boards.title') }}</span>
        </DialogTitle>
        <DialogDescription class="text-xs">
          {{ t('tasks.boards.description') }}
        </DialogDescription>
      </DialogHeader>

      <div class="space-y-4 py-1">
        <form class="space-y-2" @submit.prevent="handleCreate">
          <Label for="new-board-name" class="text-xs font-semibold">
            {{ t('tasks.boards.createTitle') }}
          </Label>
          <div class="flex items-center gap-2">
            <Input
              id="new-board-name"
              v-model="newBoardName"
              :placeholder="t('tasks.boards.namePlaceholder')"
              maxlength="80"
              class="h-9 text-xs rounded-lg flex-1"
            />
            <Button
              type="submit"
              size="sm"
              class="text-xs rounded-lg shrink-0"
              :disabled="!newBoardName.trim() || createMutation.isPending.value"
            >
              <Loader2 v-if="createMutation.isPending.value" class="h-3.5 w-3.5 animate-spin mr-1" />
              <Plus v-else class="h-3.5 w-3.5 mr-1" />
              <span>{{ t('common.create') }}</span>
            </Button>
          </div>
        </form>

        <p v-if="errorMessage" class="text-xs text-destructive">
          {{ errorMessage }}
        </p>

        <div class="border-t border-border/40 pt-3 space-y-2">
          <Label class="text-xs font-semibold text-muted-foreground">
            {{ t('tasks.boards.listTitle') }} ({{ boards.length }})
          </Label>

          <div class="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
            <div
              v-for="board in boards"
              :key="board.id"
              class="flex items-center justify-between p-2 rounded-lg border text-xs gap-2 transition-colors"
              :class="
                board.id === activeBoardId
                  ? 'border-primary/40 bg-primary/5'
                  : 'border-border/40 bg-card hover:bg-muted/30'
              "
            >
              <div v-if="editingId === board.id" class="flex items-center gap-1.5 flex-1">
                <Input
                  v-model="editingName"
                  class="h-7 text-xs rounded px-2 flex-1"
                  maxlength="80"
                  autofocus
                  @keydown.enter.prevent="saveEdit(board.id)"
                  @keydown.esc.stop.prevent="cancelEdit"
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  class="h-7 w-7 text-emerald-600"
                  :disabled="updateMutation.isPending.value"
                  @click="saveEdit(board.id)"
                >
                  <Check class="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  class="h-7 w-7"
                  @click="cancelEdit"
                >
                  <X class="h-3.5 w-3.5" />
                </Button>
              </div>

              <template v-else>
                <button
                  type="button"
                  class="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  @click="emit('select', board.id); emit('update:open', false)"
                >
                  <span class="font-medium truncate">{{ board.name }}</span>
                  <span class="text-[10px] text-muted-foreground shrink-0">
                    ({{ board.columns.length }})
                  </span>
                </button>
                <div class="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    class="h-7 w-7 text-muted-foreground hover:text-foreground"
                    @click="startEdit(board)"
                  >
                    <Pencil class="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    class="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                    :disabled="boards.length <= 1 || deleteMutation.isPending.value"
                    @click="handleDelete(board)"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </Button>
                </div>
              </template>
            </div>
          </div>
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>
