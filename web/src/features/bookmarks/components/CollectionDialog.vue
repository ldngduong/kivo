<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Plus, Trash2, Pencil, Check, X, Loader2, Folder } from 'lucide-vue-next'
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
import type { BookmarkCollectionDto } from '../types/bookmark.types'

const props = defineProps<{
  open: boolean
  collections: BookmarkCollectionDto[]
  isCreating?: boolean
  isUpdating?: boolean
  isDeleting?: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  create: [name: string]
  update: [payload: { id: string; name: string }]
  delete: [id: string]
}>()

const { t } = useI18n()
const { confirm } = useConfirmDialog()

const newName = ref('')
const editingId = ref<string | null>(null)
const editingName = ref('')
const deletingId = ref<string | null>(null)

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      newName.value = ''
      editingId.value = null
      editingName.value = ''
      deletingId.value = null
    }
  },
)

watch(
  () => props.isDeleting,
  (deleting) => {
    if (!deleting) {
      deletingId.value = null
    }
  },
)

function handleCreate() {
  const name = newName.value.trim()
  if (!name || props.isCreating) return
  emit('create', name)
  newName.value = ''
}

function startEdit(col: BookmarkCollectionDto) {
  editingId.value = col.id
  editingName.value = col.name
}

function cancelEdit() {
  editingId.value = null
  editingName.value = ''
}

function saveEdit(id: string) {
  const name = editingName.value.trim()
  if (!name || props.isUpdating) return
  emit('update', { id, name })
  editingId.value = null
  editingName.value = ''
}

async function handleDelete(id: string) {
  if (props.isDeleting || props.isUpdating) return
  const confirmed = await confirm({
    title: t('common.delete'),
    description: t('bookmarks.deleteCollectionConfirm'),
    confirmLabel: t('common.delete'),
    variant: 'destructive',
  })
  if (confirmed) {
    deletingId.value = id
    emit('delete', id)
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="(val) => emit('update:open', val)">
    <DialogContent class="sm:max-w-[440px] max-h-[88dvh] overflow-y-auto rounded-lg">
      <DialogHeader>
        <DialogTitle class="text-sm font-semibold">
          {{ t('bookmarks.collectionDialog.title') }}
        </DialogTitle>
        <DialogDescription class="text-xs">
          {{ t('bookmarks.subtitle') }}
        </DialogDescription>
      </DialogHeader>

      <div class="space-y-4 py-1">
        <form @submit.prevent="handleCreate" class="space-y-2">
          <Label for="new-collection-name" class="text-xs font-semibold">
            {{ t('bookmarks.collectionDialog.createTitle') }}
          </Label>
          <div class="flex items-center gap-2">
            <Input
              id="new-collection-name"
              v-model="newName"
              :placeholder="t('bookmarks.collectionDialog.namePlaceholder')"
              class="h-9 text-xs rounded-lg flex-1"
            />
            <Button
              type="submit"
              size="sm"
              class="text-xs rounded-lg shrink-0"
              :disabled="!newName.trim() || isCreating"
            >
              <Loader2 v-if="isCreating" class="h-3.5 w-3.5 animate-spin mr-1.5" />
              <Plus v-else class="h-3.5 w-3.5 mr-1.5" />
              <span>{{ t('bookmarks.collectionDialog.createButton') }}</span>
            </Button>
          </div>
        </form>

        <div class="border-t border-border/40 pt-3 space-y-2">
          <Label class="text-xs font-semibold text-muted-foreground">
            {{ t('bookmarks.collections') }} ({{ collections.length }})
          </Label>

          <div v-if="collections.length === 0" class="py-6 text-center text-xs text-muted-foreground">
            {{ t('bookmarks.collectionDialog.empty') }}
          </div>

          <div v-else class="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
            <div
              v-for="col in collections"
              :key="col.id"
              class="flex items-center justify-between p-2 rounded-lg border border-border/40 bg-card hover:bg-muted/30 transition-colors text-xs"
            >
              <div v-if="editingId === col.id" class="flex items-center gap-1.5 flex-1 mr-2">
                <Input
                  v-model="editingName"
                  class="h-7 text-xs rounded px-2 flex-1"
                  autofocus
                  :disabled="isUpdating"
                  @keydown.enter.prevent="saveEdit(col.id)"
                  @keydown.esc.stop.prevent="cancelEdit"
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  :aria-label="t('common.save')"
                  class="h-7 w-7 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                  :disabled="!editingName.trim() || isUpdating"
                  @click="saveEdit(col.id)"
                >
                  <Loader2 v-if="isUpdating" class="h-3.5 w-3.5 animate-spin" />
                  <Check v-else class="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  :aria-label="t('common.cancel')"
                  class="h-7 w-7 text-muted-foreground hover:bg-muted"
                  :disabled="isUpdating"
                  @click="cancelEdit"
                >
                  <X class="h-3.5 w-3.5" />
                </Button>
              </div>

              <template v-else>
                <div class="flex items-center gap-2 min-w-0 flex-1">
                  <Folder class="h-3.5 w-3.5 text-primary shrink-0" />
                  <span class="font-medium truncate text-foreground">{{ col.name }}</span>
                  <span class="text-[10px] text-muted-foreground rounded-full bg-muted px-1.5 py-0.5 shrink-0">
                    {{ col.bookmarkCount }}
                  </span>
                </div>

                <div class="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    :aria-label="t('common.edit')"
                    class="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-muted"
                    :disabled="isUpdating || isDeleting"
                    @click="startEdit(col)"
                  >
                    <Pencil class="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    :aria-label="t('common.delete')"
                    class="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                    :disabled="isUpdating || isDeleting"
                    @click="handleDelete(col.id)"
                  >
                    <Loader2 v-if="isDeleting && deletingId === col.id" class="h-3.5 w-3.5 animate-spin" />
                    <Trash2 v-else class="h-3.5 w-3.5" />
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
