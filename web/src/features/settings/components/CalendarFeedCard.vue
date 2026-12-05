<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Calendar, Check, Copy, Loader2, RefreshCw, Trash2 } from 'lucide-vue-next'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { copyToClipboard } from '@/lib/clipboard'
import { http } from '@/lib/api/http-client'
import { getApiErrorMessage } from '@/lib/api/api-error'

const emit = defineEmits<{
  success: [msg: string]
  error: [msg: string]
}>()

const { t } = useI18n()
const { confirm } = useConfirmDialog()

const enabled = ref(false)
const generatedUrl = ref('')
const isLoading = ref(false)
const copied = ref(false)
let copyTimer: ReturnType<typeof setTimeout> | null = null

onUnmounted(() => {
  if (copyTimer) clearTimeout(copyTimer)
})

async function loadStatus() {
  try {
    const { data } = await http.get<{ enabled: boolean }>('/calendar/feed-settings')
    enabled.value = data.enabled
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.error')))
  }
}

async function handleGenerate() {
  if (isLoading.value) return
  isLoading.value = true
  try {
    const { data } = await http.post<{ enabled: boolean; feedUrl: string }>('/calendar/feed-token')
    enabled.value = data.enabled
    generatedUrl.value = data.feedUrl
    emit('success', t('settings.calendar.generatedSuccess'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.error')))
  } finally {
    isLoading.value = false
  }
}

async function handleRevoke() {
  if (isLoading.value) return
  const confirmed = await confirm({
    title: t('settings.calendar.revokeButton'),
    description: t('settings.calendar.revokeConfirm'),
    confirmLabel: t('settings.calendar.revokeButton'),
    variant: 'destructive',
  })
  if (!confirmed) return
  isLoading.value = true
  try {
    await http.delete('/calendar/feed-token')
    enabled.value = false
    generatedUrl.value = ''
    emit('success', t('settings.calendar.revokedSuccess'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.error')))
  } finally {
    isLoading.value = false
  }
}

async function copyFeedUrl() {
  if (!generatedUrl.value) return
  const ok = await copyToClipboard(generatedUrl.value)
  if (!ok) {
    emit('error', t('common.copyFailed'))
    return
  }
  copied.value = true
  if (copyTimer) clearTimeout(copyTimer)
  copyTimer = setTimeout(() => {
    copied.value = false
  }, 2000)
}

onMounted(() => {
  void loadStatus()
})
</script>

<template>
  <Card class="border-border/50">
    <CardHeader class="pb-3">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2">
          <Calendar class="h-4 w-4 text-primary" />
          <CardTitle class="text-sm font-semibold">{{ t('settings.calendar.title') }}</CardTitle>
        </div>
        <span
          class="text-[11px] font-medium px-2 py-0.5 rounded-full"
          :class="enabled ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-muted text-muted-foreground'"
        >
          {{ enabled ? t('settings.calendar.active') : t('settings.calendar.inactive') }}
        </span>
      </div>
      <CardDescription class="text-xs">
        {{ t('settings.calendar.desc') }}
      </CardDescription>
    </CardHeader>
    <CardContent class="space-y-3">
      <div v-if="generatedUrl" class="space-y-1.5">
        <p class="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
          {{ t('settings.calendar.copyOnceNotice') }}
        </p>
        <div class="flex items-center gap-2">
          <Input :model-value="generatedUrl" readonly class="h-8.5 text-xs font-mono" />
          <Button type="button" variant="outline" size="sm" class="h-8.5 shrink-0 gap-1.5 text-xs" @click="copyFeedUrl">
            <Check v-if="copied" class="h-3.5 w-3.5 text-emerald-500" />
            <Copy v-else class="h-3.5 w-3.5" />
            <span>{{ copied ? t('bookmarks.copied') : t('bookmarks.copyLink') }}</span>
          </Button>
        </div>
      </div>

      <div class="flex items-center gap-2 flex-wrap">
        <Button type="button" size="sm" class="h-8.5 text-xs gap-1.5" :disabled="isLoading" @click="handleGenerate">
          <Loader2 v-if="isLoading" class="h-3.5 w-3.5 animate-spin" />
          <RefreshCw v-else class="h-3.5 w-3.5" />
          <span>{{ enabled ? t('settings.calendar.rotateButton') : t('settings.calendar.generateButton') }}</span>
        </Button>

        <Button
          v-if="enabled"
          type="button"
          variant="outline"
          size="sm"
          class="h-8.5 text-xs gap-1.5 text-destructive hover:text-destructive"
          :disabled="isLoading"
          @click="handleRevoke"
        >
          <Trash2 class="h-3.5 w-3.5" />
          <span>{{ t('settings.calendar.revokeButton') }}</span>
        </Button>
      </div>
    </CardContent>
  </Card>
</template>
