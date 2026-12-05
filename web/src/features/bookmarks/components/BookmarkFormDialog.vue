<script setup lang="ts">
import { ref, computed, watch, nextTick, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2, X, Plus, Sparkles, AlertCircle, Check } from 'lucide-vue-next'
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
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { extractBookmarkMetadata } from '../api/bookmarks.api'
import type { BookmarkDto, BookmarkCollectionDto, CreateBookmarkInput, UpdateBookmarkInput } from '../types/bookmark.types'

const props = defineProps<{
  open: boolean
  bookmarkToEdit?: BookmarkDto | null
  collections: BookmarkCollectionDto[]
  defaultCollectionId?: string
  isSubmitting?: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  submit: [values: CreateBookmarkInput | UpdateBookmarkInput]
}>()

const { t } = useI18n()

const url = ref('')
const title = ref('')
const description = ref('')
const collectionId = ref<string>('none')
const tags = ref<string[]>([])
const tagInput = ref('')
const urlError = ref('')

// State trích xuất Firecrawl
const isExtracting = ref(false)
const extractError = ref('')
const extractSuccess = ref(false)
const lastExtractedUrl = ref('')
const extractedImageUrl = ref<string | null>(null)
const extractedFaviconUrl = ref<string | null>(null)
let extractSeq = 0
let extractSuccessTimer: ReturnType<typeof setTimeout> | null = null

function clearExtractTimer() {
  if (extractSuccessTimer !== null) {
    clearTimeout(extractSuccessTimer)
    extractSuccessTimer = null
  }
}

const isEditMode = computed(() => Boolean(props.bookmarkToEdit))

watch(
  () => props.open,
  (isOpen) => {
    extractSeq += 1
    clearExtractTimer()
    if (isOpen) {
      if (props.bookmarkToEdit) {
        url.value = props.bookmarkToEdit.url || ''
        title.value = props.bookmarkToEdit.title || ''
        description.value = props.bookmarkToEdit.description || ''
        collectionId.value = props.bookmarkToEdit.collectionId || 'none'
        tags.value = [...(props.bookmarkToEdit.tags || [])]
        extractedImageUrl.value = props.bookmarkToEdit.imageUrl || null
        extractedFaviconUrl.value = props.bookmarkToEdit.faviconUrl || null
        lastExtractedUrl.value = props.bookmarkToEdit.url || ''
      } else {
        url.value = ''
        title.value = ''
        description.value = ''
        collectionId.value = props.defaultCollectionId || 'none'
        tags.value = []
        extractedImageUrl.value = null
        extractedFaviconUrl.value = null
        lastExtractedUrl.value = ''
      }
      tagInput.value = ''
      urlError.value = ''
      extractError.value = ''
      extractSuccess.value = false
      isExtracting.value = false
    } else {
      isExtracting.value = false
    }
  },
  { immediate: true },
)

onUnmounted(() => {
  extractSeq += 1
  clearExtractTimer()
})

function addTag() {
  const val = tagInput.value.trim().toLowerCase().replace(/^#/, '')
  if (!val) return
  if (tags.value.length >= 20) return
  if (!tags.value.includes(val)) {
    tags.value.push(val)
  }
  tagInput.value = ''
}

function removeTag(tagToRemove: string) {
  tags.value = tags.value.filter((t) => t !== tagToRemove)
}

function handleTagKeyDown(e: KeyboardEvent) {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault()
    addTag()
  } else if (e.key === 'Backspace' && !tagInput.value && tags.value.length > 0) {
    tags.value.pop()
  }
}

async function handleExtract(force = false) {
  let trimmedUrl = url.value.trim()
  if (!trimmedUrl) return

  // Chuẩn hóa url có http/https
  if (!/^https?:\/\//i.test(trimmedUrl)) {
    trimmedUrl = `https://${trimmedUrl}`
    url.value = trimmedUrl
  }

  try {
    new URL(trimmedUrl)
  } catch {
    urlError.value = t('common.invalidUrl')
    return
  }

  // Bỏ qua nếu vừa trích xuất xong chính url này và không yêu cầu cưỡng chế (force)
  if (!force && lastExtractedUrl.value === trimmedUrl) {
    return
  }

  urlError.value = ''
  extractError.value = ''
  extractSuccess.value = false
  clearExtractTimer()
  isExtracting.value = true
  const seq = ++extractSeq

  try {
    const res = await extractBookmarkMetadata(trimmedUrl)
    if (seq !== extractSeq) return
    if (res.success) {
      if (res.title) {
        title.value = res.title
      }
      if (res.description) {
        description.value = res.description
      }
      extractedImageUrl.value = res.imageUrl || null
      extractedFaviconUrl.value = res.faviconUrl || null
      lastExtractedUrl.value = trimmedUrl
      extractSuccess.value = true
      extractSuccessTimer = setTimeout(() => {
        extractSuccess.value = false
        extractSuccessTimer = null
      }, 3000)
    } else {
      extractError.value =
        res.error || t('bookmarks.form.extractErrorNotice')
    }
  } catch (err: any) {
    if (seq !== extractSeq) return
    extractError.value =
      err?.response?.data?.message ||
      err?.message ||
      t('bookmarks.form.extractErrorNotice')
  } finally {
    if (seq === extractSeq) {
      isExtracting.value = false
    }
  }
}

function handleUrlBlur() {
  // Tự động trích xuất khi rời khỏi ô URL nếu chưa có tiêu đề
  if (url.value.trim() && !title.value.trim() && !isExtracting.value) {
    handleExtract(false)
  }
}

function handleUrlPaste() {
  nextTick(() => {
    if (url.value.trim() && !isExtracting.value) {
      handleExtract(true)
    }
  })
}

function handleSubmit() {
  urlError.value = ''
  let trimmedUrl = url.value.trim()
  if (!trimmedUrl) {
    urlError.value = t('common.urlRequired')
    return
  }

  if (!/^https?:\/\//i.test(trimmedUrl)) {
    trimmedUrl = `https://${trimmedUrl}`
  }

  try {
    new URL(trimmedUrl)
  } catch {
    urlError.value = t('common.invalidUrl')
    return
  }

  const selectedCol = collectionId.value === 'none' ? null : collectionId.value

  if (isEditMode.value) {
    emit('submit', {
      url: trimmedUrl,
      title: title.value.trim() || null,
      description: description.value.trim() || null,
      imageUrl: extractedImageUrl.value,
      faviconUrl: extractedFaviconUrl.value,
      collectionId: selectedCol,
      tags: tags.value,
    } as UpdateBookmarkInput)
  } else {
    emit('submit', {
      url: trimmedUrl,
      title: title.value.trim() || undefined,
      description: description.value.trim() || undefined,
      imageUrl: extractedImageUrl.value || undefined,
      faviconUrl: extractedFaviconUrl.value || undefined,
      collectionId: selectedCol || undefined,
      tags: tags.value.length ? tags.value : undefined,
    } as CreateBookmarkInput)
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="(val) => emit('update:open', val)">
    <DialogContent class="sm:max-w-[480px] max-h-[90dvh] overflow-y-auto rounded-lg">
      <DialogHeader>
        <DialogTitle class="text-sm font-semibold">
          {{ isEditMode ? t('bookmarks.form.editTitle') : t('bookmarks.form.createTitle') }}
        </DialogTitle>
        <DialogDescription class="text-xs">
          {{ t('bookmarks.subtitle') }}
        </DialogDescription>
      </DialogHeader>

      <form @submit.prevent="handleSubmit" class="space-y-3.5 py-1">
        <!-- URL Input kèm nút Trích xuất Firecrawl -->
        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <Label for="bookmark-url" class="text-xs font-semibold">
              {{ t('bookmarks.form.urlLabel') }}
            </Label>
            <button
              v-if="url.trim()"
              type="button"
              class="text-[11px] text-primary hover:underline flex items-center gap-1 cursor-pointer"
              :disabled="isExtracting"
              @click="handleExtract(true)"
            >
              <Loader2 v-if="isExtracting" class="h-3 w-3 animate-spin" />
              <Check v-else-if="extractSuccess" class="h-3 w-3 text-emerald-500" />
              <Sparkles v-else class="h-3 w-3 text-amber-500" />
              <span>
                {{
                  isExtracting
                    ? t('bookmarks.form.extracting')
                    : extractSuccess
                      ? t('bookmarks.form.extractSuccess')
                      : t('bookmarks.form.extractButton')
                }}
              </span>
            </button>
          </div>

          <div class="relative">
            <Input
              id="bookmark-url"
              v-model="url"
              :placeholder="t('bookmarks.form.urlPlaceholder')"
              class="h-9 text-xs rounded-lg pr-9"
              :class="{ 'border-destructive focus-visible:ring-destructive': Boolean(urlError) }"
              @blur="handleUrlBlur"
              @paste="handleUrlPaste"
              autofocus
            />
            <div class="absolute right-2.5 top-2.5 flex items-center">
              <Loader2 v-if="isExtracting" class="h-4 w-4 animate-spin text-primary" />
            </div>
          </div>

          <!-- Thông báo lỗi trích xuất (ví dụ Facebook hoặc chặn bot) -->
          <div
            v-if="extractError"
            class="rounded-md bg-amber-500/10 border border-amber-500/30 p-2 text-[11px] text-amber-700 dark:text-amber-400 flex items-start gap-1.5"
          >
            <AlertCircle class="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div class="flex-1 leading-normal">
              <p>{{ extractError }}</p>
            </div>
            <button
              type="button"
              class="hover:opacity-75 cursor-pointer text-muted-foreground"
              @click="extractError = ''"
            >
              <X class="h-3 w-3" />
            </button>
          </div>

          <p v-if="urlError" class="text-[11px] text-destructive">
            {{ urlError }}
          </p>
        </div>

        <!-- Preview ảnh nếu đã trích xuất được -->
        <div
          v-if="extractedImageUrl"
          class="h-28 w-full rounded-md overflow-hidden bg-muted/30 border border-border/30 relative group"
        >
          <img
            :src="extractedImageUrl"
            alt="Preview"
            class="h-full w-full object-cover"
            @error="extractedImageUrl = null"
          />
          <button
            type="button"
            class="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors cursor-pointer"
            :title="t('common.delete')"
            :aria-label="t('common.delete')"
            @click="extractedImageUrl = null"
          >
            <X class="h-3 w-3" />
          </button>
        </div>

        <!-- Title Input (Auto-filled by Firecrawl or manual) -->
        <div class="space-y-1.5">
          <Label for="bookmark-title" class="text-xs font-semibold">
            {{ t('bookmarks.form.titleLabel') }}
          </Label>
          <Input
            id="bookmark-title"
            v-model="title"
            :placeholder="t('bookmarks.form.titlePlaceholder')"
            class="h-9 text-xs rounded-lg"
          />
        </div>

        <!-- Description Textarea (Auto-filled by Firecrawl or manual) -->
        <div class="space-y-1.5">
          <Label for="bookmark-description" class="text-xs font-semibold">
            {{ t('bookmarks.form.descLabel') }}
          </Label>
          <Textarea
            id="bookmark-description"
            v-model="description"
            :placeholder="t('bookmarks.form.descPlaceholder')"
            class="min-h-[70px] text-xs rounded-lg resize-none"
          />
        </div>

        <!-- Collection Select Dropdown -->
        <div class="space-y-1.5">
          <Label class="text-xs font-semibold">
            {{ t('bookmarks.form.collectionLabel') }}
          </Label>
          <Select v-model="collectionId">
            <SelectTrigger class="h-9 text-xs rounded-lg w-full">
              <SelectValue :placeholder="t('bookmarks.form.noCollection')" />
            </SelectTrigger>
            <SelectContent class="rounded-lg">
              <SelectItem value="none" class="text-xs cursor-pointer">
                {{ t('bookmarks.form.noCollection') }}
              </SelectItem>
              <SelectItem
                v-for="col in collections"
                :key="col.id"
                :value="col.id"
                class="text-xs cursor-pointer"
              >
                {{ col.name }} ({{ col.bookmarkCount }})
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <!-- Tags Input -->
        <div class="space-y-1.5">
          <Label for="bookmark-tags" class="text-xs font-semibold">
            {{ t('bookmarks.form.tagsLabel') }}
          </Label>
          <div class="p-1.5 min-h-[38px] rounded-lg border border-input bg-transparent flex flex-wrap items-center gap-1.5 focus-within:ring-1 focus-within:ring-ring">
            <span
              v-for="tag in tags"
              :key="tag"
              class="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium bg-muted text-foreground"
            >
              #{{ tag }}
              <button
                type="button"
                :aria-label="t('common.delete')"
                class="hover:text-destructive cursor-pointer"
                @click="removeTag(tag)"
              >
                <X class="h-3 w-3" />
              </button>
            </span>
            <input
              id="bookmark-tags"
              v-model="tagInput"
              :placeholder="tags.length === 0 ? t('bookmarks.form.tagsPlaceholder') : ''"
              class="flex-1 bg-transparent text-xs border-0 outline-hidden px-1 py-0.5 min-w-[120px] placeholder:text-muted-foreground"
              @keydown="handleTagKeyDown"
              @blur="addTag"
            />
          </div>
        </div>

        <DialogFooter class="pt-2 flex-row items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="text-xs rounded-lg"
            @click="emit('update:open', false)"
          >
            {{ t('common.cancel') }}
          </Button>
          <Button
            type="submit"
            size="sm"
            class="text-xs rounded-lg font-semibold"
            :disabled="isSubmitting"
          >
            <Loader2 v-if="isSubmitting" class="h-3.5 w-3.5 animate-spin mr-1.5" />
            <Plus v-else-if="!isEditMode" class="h-3.5 w-3.5 mr-1.5" />
            <span>{{ isEditMode ? t('common.save') : t('bookmarks.addBookmark') }}</span>
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
