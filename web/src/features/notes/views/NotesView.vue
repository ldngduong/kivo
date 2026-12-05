<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { refDebounced } from '@vueuse/core'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { useI18n } from 'vue-i18n'
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  Eye,
  FileText,
  ImagePlus,
  Loader2,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
} from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import TaskAttachmentsSection from '@/features/tasks/components/TaskAttachmentsSection.vue'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { renderMarkdown } from '@/lib/markdown'
import { uploadImage } from '@/lib/api/storage.api'
import { resolveImageUrl } from '@/features/tasks/utils/task.utils'
import { getApiErrorMessage } from '@/lib/api/api-error'
import { useWorkspaceStore } from '@/stores/workspace.store'
import {
  archiveNote,
  createNote,
  deleteNote,
  getNote,
  listNotes,
  restoreNote,
  updateNote,
} from '../api/notes.api'
import type { NoteDto } from '../types/note.types'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const queryClient = useQueryClient()
const workspaceStore = useWorkspaceStore()
const { confirm } = useConfirmDialog()

const searchQuery = ref('')
const debouncedSearch = refDebounced(searchQuery, 300)
const showArchived = ref(false)
const activeNoteId = ref<string | null>(null)
const deepLinkNote = ref<NoteDto | null>(null)
const mobileShowEditor = ref(false)
const editorMode = ref<'write' | 'preview'>('write')

// Draft editor state
const draftTitle = ref('')
const draftContent = ref('')
const draftTags = ref('')
const lastSyncedUpdatedAt = ref<string | null>(null)
const saveState = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
const errorMsg = ref('')
const isCreating = ref(false)
const isMutatingNote = ref(false)
const isUploadingImg = ref(false)
const imageInputRef = ref<HTMLInputElement | null>(null)
let autosaveTimer: ReturnType<typeof setTimeout> | null = null
let hasPendingAutosave = false

const { data: notesResponse, isLoading, isError } = useQuery({
  queryKey: computed(() => [
    'notes',
    workspaceStore.currentWorkspaceId,
    debouncedSearch.value,
    showArchived.value,
  ]),
  queryFn: () =>
    listNotes({
      search: debouncedSearch.value.trim() || undefined,
      archived: showArchived.value,
      limit: 100,
    }),
  enabled: computed(() => Boolean(workspaceStore.currentWorkspaceId)),
})

const notes = computed(() => notesResponse.value?.data ?? [])
const activeNote = computed(() => {
  if (!activeNoteId.value) return null
  return (
    notes.value.find((n) => n.id === activeNoteId.value) ??
    (deepLinkNote.value?.id === activeNoteId.value ? deepLinkNote.value : null)
  )
})

const renderedMarkdown = computed(() => renderMarkdown(draftContent.value))

function clearAutosaveTimer() {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer)
    autosaveTimer = null
  }
}

async function flushPendingAutosave() {
  if (!hasPendingAutosave) return
  clearAutosaveTimer()
  await persistCurrentNote()
}

onUnmounted(() => {
  clearAutosaveTimer()
})

function clearNoteIdQuery() {
  if (route.query.noteId) {
    const { noteId: _ignored, ...rest } = route.query
    void router.replace({ query: rest })
  }
}

function applySelectedNote(note: NoteDto, fromDeepLink = false) {
  activeNoteId.value = note.id
  deepLinkNote.value = fromDeepLink ? note : null
  draftTitle.value = note.title
  draftContent.value = note.content
  draftTags.value = note.tags.join(', ')
  lastSyncedUpdatedAt.value = note.updatedAt
  saveState.value = 'idle'
  errorMsg.value = ''
  hasPendingAutosave = false
  mobileShowEditor.value = true
}

async function selectNote(note: NoteDto, options?: { fromDeepLink?: boolean }) {
  if (activeNoteId.value && activeNoteId.value !== note.id) {
    await flushPendingAutosave()
  } else {
    clearAutosaveTimer()
  }
  if (!options?.fromDeepLink) {
    clearNoteIdQuery()
  }
  applySelectedNote(note, Boolean(options?.fromDeepLink))
}

async function switchTab(archived: boolean) {
  if (showArchived.value === archived) return
  await flushPendingAutosave()
  clearNoteIdQuery()
  showArchived.value = archived
  activeNoteId.value = null
  deepLinkNote.value = null
  mobileShowEditor.value = false
  draftTitle.value = ''
  draftContent.value = ''
  draftTags.value = ''
  lastSyncedUpdatedAt.value = null
  saveState.value = 'idle'
  errorMsg.value = ''
}

watch(
  () => workspaceStore.currentWorkspaceId,
  () => {
    clearAutosaveTimer()
    hasPendingAutosave = false
    searchQuery.value = ''
    showArchived.value = false
    activeNoteId.value = null
    deepLinkNote.value = null
    mobileShowEditor.value = false
    draftTitle.value = ''
    draftContent.value = ''
    draftTags.value = ''
    lastSyncedUpdatedAt.value = null
    saveState.value = 'idle'
    errorMsg.value = ''
  },
)

// Deep-link ?noteId=... or auto-select first note
const openingNoteId = ref<string | null>(null)
watch(
  [() => route.query.noteId, notes],
  async ([noteIdQuery, list]) => {
    if (typeof noteIdQuery === 'string' && noteIdQuery) {
      if (activeNoteId.value === noteIdQuery) return
      const found = list.find((n) => n.id === noteIdQuery)
      if (found) {
        await selectNote(found, { fromDeepLink: true })
        return
      }
      if (openingNoteId.value === noteIdQuery) return
      openingNoteId.value = noteIdQuery
      try {
        const fetched = await getNote(noteIdQuery)
        if (fetched.isArchived !== showArchived.value) {
          showArchived.value = fetched.isArchived
        }
        await selectNote(fetched, { fromDeepLink: true })
      } catch {
        clearNoteIdQuery()
      } finally {
        openingNoteId.value = null
      }
      return
    }
    if (!activeNoteId.value && list.length > 0 && list[0]) {
      applySelectedNote(list[0], false)
      mobileShowEditor.value = false
    }
  },
  { immediate: true },
)

async function handleCreateNote() {
  if (isCreating.value) return
  await flushPendingAutosave()
  isCreating.value = true
  errorMsg.value = ''
  try {
    const created = await createNote({
      title: t('notes.untitled'),
      content: '',
    })
    clearNoteIdQuery()
    showArchived.value = false
    await queryClient.invalidateQueries({ queryKey: ['notes'] })
    applySelectedNote(created, true)
    editorMode.value = 'write'
  } catch (err) {
    errorMsg.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    isCreating.value = false
  }
}

function scheduleAutosave() {
  if (!activeNoteId.value) return
  hasPendingAutosave = true
  clearAutosaveTimer()
  autosaveTimer = setTimeout(() => {
    void persistCurrentNote()
  }, 650)
}

async function persistCurrentNote() {
  const targetNoteId = activeNoteId.value
  if (!targetNoteId) return
  hasPendingAutosave = false
  clearAutosaveTimer()

  const titleClean = draftTitle.value.trim() || t('notes.untitled')
  const contentSnapshot = draftContent.value
  const parsedTags = draftTags.value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const expectedAt = lastSyncedUpdatedAt.value ?? undefined

  saveState.value = 'saving'
  errorMsg.value = ''
  try {
    const updated = await updateNote(targetNoteId, {
      title: titleClean,
      content: contentSnapshot,
      tags: parsedTags,
      expectedUpdatedAt: expectedAt,
    })
    if (activeNoteId.value === targetNoteId) {
      lastSyncedUpdatedAt.value = updated.updatedAt
      if (deepLinkNote.value?.id === targetNoteId) {
        deepLinkNote.value = updated
      }
      saveState.value = 'saved'
    }
    await queryClient.invalidateQueries({ queryKey: ['notes'] })
  } catch (err) {
    if (activeNoteId.value === targetNoteId) {
      saveState.value = 'error'
      errorMsg.value = getApiErrorMessage(err, t('common.error'))
    }
  }
}

async function handleTogglePin() {
  if (!activeNote.value || isMutatingNote.value) return
  const targetId = activeNote.value.id
  const nextPinned = !activeNote.value.isPinned
  isMutatingNote.value = true
  errorMsg.value = ''
  try {
    const updated = await updateNote(targetId, { isPinned: nextPinned })
    if (activeNoteId.value === targetId) {
      lastSyncedUpdatedAt.value = updated.updatedAt
      if (deepLinkNote.value?.id === targetId) {
        deepLinkNote.value = updated
      }
    }
    await queryClient.invalidateQueries({ queryKey: ['notes'] })
  } catch (err) {
    errorMsg.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    isMutatingNote.value = false
  }
}

async function handleArchiveToggle() {
  if (!activeNote.value || isMutatingNote.value) return
  await flushPendingAutosave()
  const target = activeNote.value
  isMutatingNote.value = true
  errorMsg.value = ''
  try {
    if (target.isArchived) {
      await restoreNote(target.id)
    } else {
      await archiveNote(target.id)
    }
    clearNoteIdQuery()
    activeNoteId.value = null
    deepLinkNote.value = null
    mobileShowEditor.value = false
    await queryClient.invalidateQueries({ queryKey: ['notes'] })
  } catch (err) {
    errorMsg.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    isMutatingNote.value = false
  }
}

async function handleDeleteNote() {
  if (!activeNote.value || isMutatingNote.value) return
  const confirmed = await confirm({
    title: t('common.delete'),
    description: t('notes.deleteConfirm'),
    confirmLabel: t('common.delete'),
    variant: 'destructive',
  })
  if (!confirmed) return

  clearAutosaveTimer()
  hasPendingAutosave = false
  const targetId = activeNote.value.id
  isMutatingNote.value = true
  errorMsg.value = ''
  try {
    await deleteNote(targetId)
    clearNoteIdQuery()
    activeNoteId.value = null
    deepLinkNote.value = null
    mobileShowEditor.value = false
    await queryClient.invalidateQueries({ queryKey: ['notes'] })
  } catch (err) {
    errorMsg.value = getApiErrorMessage(err, t('common.error'))
  } finally {
    isMutatingNote.value = false
  }
}

async function handleInsertImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !activeNoteId.value) return
  const targetNoteId = activeNoteId.value
  isUploadingImg.value = true
  errorMsg.value = ''
  try {
    const { url } = await uploadImage(file)
    if (activeNoteId.value !== targetNoteId) return
    const resolved = resolveImageUrl(url)
    draftContent.value = `${draftContent.value}\n\n![${file.name}](${resolved})\n`
    scheduleAutosave()
  } catch (err) {
    errorMsg.value = getApiErrorMessage(err, t('tasks.form.uploadFailed'))
  } finally {
    isUploadingImg.value = false
  }
}
</script>

<template>
  <div class="h-full flex flex-col lg:flex-row gap-4 min-h-0 select-none">
    <!-- Left Pane: Notes List (on mobile, hidden when editor is active) -->
    <div
      class="w-full lg:w-72 xl:w-80 flex-col border border-border/50 rounded-xl bg-card/50 overflow-hidden shrink-0 flex-1 lg:flex-none"
      :class="mobileShowEditor && activeNote ? 'hidden lg:flex' : 'flex'"
    >
      <div class="p-3 border-b border-border/40 space-y-2">
        <div class="flex items-center gap-2">
          <div class="relative flex-1">
            <Search class="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              v-model="searchQuery"
              :placeholder="t('notes.searchPlaceholder')"
              class="pl-8 h-8.5 text-xs rounded-lg"
            />
          </div>
          <Button
            type="button"
            size="icon"
            class="h-8.5 w-8.5 shrink-0 rounded-lg"
            :disabled="isCreating"
            :title="t('notes.newNote')"
            :aria-label="t('notes.newNote')"
            @click="handleCreateNote"
          >
            <Loader2 v-if="isCreating" class="h-4 w-4 animate-spin" />
            <Plus v-else class="h-4 w-4" />
          </Button>
        </div>

        <div class="flex items-center gap-1">
          <button
            type="button"
            class="flex-1 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors"
            :class="!showArchived ? 'bg-primary/10 text-primary font-semibold' : 'text-muted-foreground hover:bg-muted'"
            @click="switchTab(false)"
          >
            {{ t('notes.activeTab') }}
          </button>
          <button
            type="button"
            class="flex-1 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors"
            :class="showArchived ? 'bg-primary/10 text-primary font-semibold' : 'text-muted-foreground hover:bg-muted'"
            @click="switchTab(true)"
          >
            {{ t('notes.archivedTab') }}
          </button>
        </div>
      </div>

      <div class="flex-1 overflow-y-auto divide-y divide-border/30">
        <div v-if="isLoading" class="p-6 flex items-center justify-center text-xs text-muted-foreground gap-2">
          <Loader2 class="h-4 w-4 animate-spin text-primary" />
          <span>{{ t('common.loading') }}</span>
        </div>

        <div v-else-if="isError" class="p-6 text-center text-xs text-destructive">
          {{ t('common.error') }}
        </div>

        <div v-else-if="notes.length === 0" class="p-6 text-center text-xs text-muted-foreground space-y-2">
          <FileText class="h-6 w-6 mx-auto opacity-40" />
          <p>{{ t('notes.empty') }}</p>
        </div>

        <button
          v-for="note in notes"
          :key="note.id"
          type="button"
          class="w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer space-y-1"
          :class="activeNoteId === note.id ? 'bg-primary/10' : 'hover:bg-muted/50'"
          @click="selectNote(note)"
        >
          <div class="flex items-center justify-between gap-1.5">
            <span class="text-xs font-semibold truncate text-foreground">{{ note.title }}</span>
            <Pin v-if="note.isPinned" class="h-3 w-3 text-amber-500 shrink-0" />
          </div>
          <p class="text-[11px] text-muted-foreground line-clamp-1">
            {{ note.content || t('notes.emptyBody') }}
          </p>
          <div v-if="note.tags.length > 0" class="flex items-center gap-1 flex-wrap">
            <span
              v-for="tag in note.tags.slice(0, 3)"
              :key="tag"
              class="text-[10px] px-1.5 py-0.25 rounded bg-muted text-muted-foreground"
            >
              #{{ tag }}
            </span>
          </div>
        </button>
      </div>
    </div>

    <!-- Right Pane: Markdown Editor -->
    <div
      class="flex-1 min-w-0 flex-col border border-border/50 rounded-xl bg-card/40 overflow-hidden"
      :class="mobileShowEditor && activeNote ? 'flex' : 'hidden lg:flex'"
    >
      <div
        v-if="!activeNote"
        class="flex-1 flex flex-col items-center justify-center p-8 text-center text-muted-foreground gap-3"
      >
        <FileText class="h-10 w-10 opacity-30" />
        <p class="text-sm font-medium text-foreground">{{ t('notes.selectOrCreate') }}</p>
        <Button
          type="button"
          size="sm"
          class="h-8.5 text-xs gap-1.5"
          :disabled="isCreating"
          @click="handleCreateNote"
        >
          <Loader2 v-if="isCreating" class="h-3.5 w-3.5 animate-spin" />
          <Plus v-else class="h-3.5 w-3.5" />
          <span>{{ t('notes.newNote') }}</span>
        </Button>
      </div>

      <template v-else>
        <!-- Editor Toolbar -->
        <div class="px-3 sm:px-4 py-2.5 border-b border-border/40 flex flex-wrap items-center justify-between gap-2 bg-muted/20">
          <div class="flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              class="h-7.5 w-7.5 lg:hidden shrink-0"
              :aria-label="t('tasks.detail.back')"
              @click="mobileShowEditor = false"
            >
              <ArrowLeft class="h-4 w-4" />
            </Button>

            <div class="flex items-center p-0.5 rounded-lg border border-border/60 bg-background">
              <button
                type="button"
                class="px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1 cursor-pointer"
                :class="editorMode === 'write' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'"
                @click="editorMode = 'write'"
              >
                <Pencil class="h-3 w-3" />
                <span>{{ t('notes.write') }}</span>
              </button>
              <button
                type="button"
                class="px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1 cursor-pointer"
                :class="editorMode === 'preview' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'"
                @click="editorMode = 'preview'"
              >
                <Eye class="h-3 w-3" />
                <span>{{ t('notes.preview') }}</span>
              </button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              class="h-7.5 text-xs gap-1"
              :title="t('notes.insertImage')"
              :aria-label="t('notes.insertImage')"
              :disabled="isUploadingImg"
              @click="imageInputRef?.click()"
            >
              <Loader2 v-if="isUploadingImg" class="h-3 w-3 animate-spin" />
              <ImagePlus v-else class="h-3.5 w-3.5" />
              <span class="hidden sm:inline">{{ t('notes.insertImage') }}</span>
            </Button>
            <input
              ref="imageInputRef"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              class="hidden"
              @change="handleInsertImage"
            />
          </div>

          <div class="flex items-center gap-1.5">
            <span v-if="saveState === 'saving'" class="text-[11px] text-muted-foreground flex items-center gap-1">
              <Loader2 class="h-3 w-3 animate-spin" />
              {{ t('notes.saving') }}
            </span>
            <span v-else-if="saveState === 'saved'" class="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
              <Check class="h-3 w-3" />
              {{ t('notes.saved') }}
            </span>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              class="h-7.5 w-7.5"
              :class="activeNote.isPinned ? 'text-amber-500' : 'text-muted-foreground'"
              :title="t('notes.pin')"
              :aria-label="t('notes.pin')"
              :disabled="isMutatingNote"
              @click="handleTogglePin"
            >
              <Pin class="h-3.5 w-3.5" />
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              class="h-7.5 w-7.5 text-muted-foreground"
              :title="activeNote.isArchived ? t('notes.restore') : t('tasks.detail.archive')"
              :aria-label="activeNote.isArchived ? t('notes.restore') : t('tasks.detail.archive')"
              :disabled="isMutatingNote"
              @click="handleArchiveToggle"
            >
              <ArchiveRestore v-if="activeNote.isArchived" class="h-3.5 w-3.5" />
              <Archive v-else class="h-3.5 w-3.5" />
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              class="h-7.5 w-7.5 text-muted-foreground hover:text-destructive"
              :title="t('common.delete')"
              :aria-label="t('common.delete')"
              :disabled="isMutatingNote"
              @click="handleDeleteNote"
            >
              <Trash2 class="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <p v-if="errorMsg" class="px-4 py-2 text-xs text-destructive bg-destructive/10 border-b border-destructive/20">
          {{ errorMsg }}
        </p>

        <!-- Title + Tags + Content -->
        <div class="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3">
          <Input
            v-model="draftTitle"
            class="border-0 bg-transparent px-0 text-lg sm:text-xl font-bold shadow-none focus-visible:ring-0 h-auto"
            :placeholder="t('notes.titlePlaceholder')"
            @input="scheduleAutosave"
          />

          <Input
            v-model="draftTags"
            class="h-8 text-xs rounded-lg bg-muted/30"
            :placeholder="t('notes.tagsPlaceholder')"
            @input="scheduleAutosave"
          />

          <Textarea
            v-if="editorMode === 'write'"
            v-model="draftContent"
            rows="16"
            class="min-h-[300px] font-mono text-xs sm:text-sm leading-relaxed rounded-lg select-text"
            :placeholder="t('notes.contentPlaceholder')"
            @input="scheduleAutosave"
          />

          <div
            v-else
            class="min-h-[300px] rounded-lg border border-border/40 bg-background/60 p-4 text-sm leading-relaxed select-text space-y-2.5 [&_h1]:text-xl [&_h1]:font-bold [&_h2]:text-lg [&_h2]:font-bold [&_h3]:text-base [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_pre]:bg-muted [&_pre]:p-3 [&_pre]:rounded-md [&_pre]:overflow-x-auto [&_pre]:font-mono [&_code]:font-mono [&_a]:text-primary [&_a]:underline [&_img]:max-w-full [&_img]:rounded-lg"
            v-html="renderedMarkdown"
          />

          <TaskAttachmentsSection :note-id="activeNote.id" />
        </div>
      </template>
    </div>
  </div>
</template>
