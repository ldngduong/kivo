<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Plus, Trash2, Pencil, Check, X, Loader2, Tag } from 'lucide-vue-next'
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
import { useCreateLabel, useDeleteLabel, useUpdateLabel } from '../mutations/task.mutations'
import { getApiErrorMessage } from '@/lib/api/api-error'
import type { TaskLabelDto } from '../types/task.types'

const props = defineProps<{
  open: boolean
  labels: TaskLabelDto[]
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
}>()

const { t } = useI18n()
const { confirm } = useConfirmDialog()

const COLOR_PRESETS = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#64748b',
]

const createMutation = useCreateLabel()
const updateMutation = useUpdateLabel()
const deleteMutation = useDeleteLabel()

const newName = ref('')
const newColor = ref('#3b82f6')
const editingId = ref<string | null>(null)
const editingName = ref('')
const editingColor = ref('#3b82f6')
const errorMessage = ref('')

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      newName.value = ''
      editingId.value = null
      editingName.value = ''
      errorMessage.value = ''
    }
  },
)

async function handleCreate() {
  const name = newName.value.trim()
  if (!name || createMutation.isPending.value) return
  errorMessage.value = ''
  try {
    await createMutation.mutateAsync({ name, color: newColor.value })
    newName.value = ''
  } catch (err) {
    errorMessage.value = getApiErrorMessage(err, t('common.error'))
  }
}

function startEdit(label: TaskLabelDto) {
  editingId.value = label.id
  editingName.value = label.name
  editingColor.value = label.color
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
    await updateMutation.mutateAsync({
      id,
      input: { name, color: editingColor.value },
    })
    editingId.value = null
  } catch (err) {
    errorMessage.value = getApiErrorMessage(err, t('common.error'))
  }
}

async function handleDelete(id: string) {
  if (deleteMutation.isPending.value) return
  const confirmed = await confirm({
    title: t('common.delete'),
    description: t('tasks.labels.deleteConfirm'),
    confirmLabel: t('common.delete'),
    variant: 'destructive',
  })
  if (!confirmed) return
  errorMessage.value = ''
  try {
    await deleteMutation.mutateAsync(id)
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
          <Tag class="h-4 w-4 text-primary" />
          <span>{{ t('tasks.labels.title') }}</span>
        </DialogTitle>
        <DialogDescription class="text-xs">
          {{ t('tasks.labels.description') }}
        </DialogDescription>
      </DialogHeader>

      <div class="space-y-4 py-1">
        <form class="space-y-2.5" @submit.prevent="handleCreate">
          <Label for="new-label-name" class="text-xs font-semibold">
            {{ t('tasks.labels.createTitle') }}
          </Label>
          <div class="flex items-center gap-2">
            <Input
              id="new-label-name"
              v-model="newName"
              :placeholder="t('tasks.labels.namePlaceholder')"
              maxlength="40"
              class="h-9 text-xs rounded-lg flex-1"
            />
            <Button
              type="submit"
              size="sm"
              class="text-xs rounded-lg shrink-0"
              :disabled="!newName.trim() || createMutation.isPending.value"
            >
              <Loader2 v-if="createMutation.isPending.value" class="h-3.5 w-3.5 animate-spin mr-1" />
              <Plus v-else class="h-3.5 w-3.5 mr-1" />
              <span>{{ t('common.create') }}</span>
            </Button>
          </div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <button
              v-for="color in COLOR_PRESETS"
              :key="color"
              type="button"
              class="h-5 w-5 rounded-full transition-transform cursor-pointer"
              :class="newColor === color ? 'ring-2 ring-offset-2 ring-foreground scale-110' : 'opacity-80 hover:opacity-100'"
              :style="{ backgroundColor: color }"
              @click="newColor = color"
            />
          </div>
        </form>

        <p v-if="errorMessage" class="text-xs text-destructive">
          {{ errorMessage }}
        </p>

        <div class="border-t border-border/40 pt-3 space-y-2">
          <Label class="text-xs font-semibold text-muted-foreground">
            {{ t('tasks.labels.listTitle') }} ({{ labels.length }})
          </Label>

          <div v-if="labels.length === 0" class="py-6 text-center text-xs text-muted-foreground">
            {{ t('tasks.labels.empty') }}
          </div>

          <div v-else class="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
            <div
              v-for="label in labels"
              :key="label.id"
              class="flex items-center justify-between p-2 rounded-lg border border-border/40 bg-card text-xs gap-2"
            >
              <div v-if="editingId === label.id" class="flex items-center gap-1.5 flex-1">
                <input
                  v-model="editingColor"
                  type="color"
                  class="h-6 w-6 rounded cursor-pointer border-0 bg-transparent shrink-0"
                />
                <Input
                  v-model="editingName"
                  class="h-7 text-xs rounded px-2 flex-1"
                  maxlength="40"
                  autofocus
                  @keydown.enter.prevent="saveEdit(label.id)"
                  @keydown.esc.stop.prevent="cancelEdit"
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  class="h-7 w-7 text-emerald-600"
                  :disabled="updateMutation.isPending.value"
                  @click="saveEdit(label.id)"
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
                <div class="flex items-center gap-2 min-w-0 flex-1">
                  <span
                    class="h-3 w-3 rounded-full shrink-0"
                    :style="{ backgroundColor: label.color }"
                  />
                  <span class="font-medium truncate">{{ label.name }}</span>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    class="h-7 w-7 text-muted-foreground hover:text-foreground"
                    @click="startEdit(label)"
                  >
                    <Pencil class="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    class="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                    :disabled="deleteMutation.isPending.value"
                    @click="handleDelete(label.id)"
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
