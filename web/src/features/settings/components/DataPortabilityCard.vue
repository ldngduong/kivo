<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQueryClient } from '@tanstack/vue-query'
import {
  CloudUpload,
  Database,
  Download,
  FileArchive,
  Loader2,
  Upload,
} from 'lucide-vue-next'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { http } from '@/lib/api/http-client'
import { getApiErrorMessage } from '@/lib/api/api-error'

interface BackupSettingsDto {
  enabled: boolean
  keepLast: number
  lastBackupAt: string | null
  lastBackupKey: string | null
  lastBackupError: string | null
}

const emit = defineEmits<{
  success: [msg: string]
  error: [msg: string]
}>()

const { t, locale } = useI18n()
const queryClient = useQueryClient()

const isExporting = ref<'json' | 'zip' | null>(null)
const isImporting = ref(false)
const importFileRef = ref<HTMLInputElement | null>(null)
const importResultMsg = ref('')

const backupEnabled = ref(false)
const backupKeepLast = ref(30)
const lastBackupAt = ref<string | null>(null)
const lastBackupError = ref<string | null>(null)
const isSavingBackup = ref(false)
const isRunningBackup = ref(false)

async function loadBackupSettings() {
  try {
    const { data } = await http.get<BackupSettingsDto>('/backups/settings')
    backupEnabled.value = data.enabled
    backupKeepLast.value = data.keepLast
    lastBackupAt.value = data.lastBackupAt
    lastBackupError.value = data.lastBackupError
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.error')))
  }
}

async function resolveBlobError(err: unknown): Promise<string> {
  const maybeResponse = (err as { response?: { data?: unknown } } | null)?.response
  if (maybeResponse?.data instanceof Blob) {
    try {
      const text = await maybeResponse.data.text()
      const parsed = JSON.parse(text) as { message?: string | string[] }
      if (typeof parsed.message === 'string' && parsed.message) return parsed.message
      if (Array.isArray(parsed.message) && parsed.message[0]) return parsed.message[0]
    } catch {
      // fall through
    }
  }
  return getApiErrorMessage(err, t('common.error'))
}

async function handleExport(format: 'json' | 'markdown-zip') {
  if (isExporting.value !== null) return
  isExporting.value = format === 'json' ? 'json' : 'zip'
  try {
    const res = await http.get('/export', {
      params: { format },
      responseType: 'blob',
      timeout: 120_000,
    })
    const blobUrl = URL.createObjectURL(res.data as Blob)
    const link = document.createElement('a')
    const dateSlug = new Date().toISOString().slice(0, 10)
    link.href = blobUrl
    link.download = format === 'json' ? `kivo-export-${dateSlug}.json` : `kivo-export-${dateSlug}.zip`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(blobUrl)
    emit('success', t('settings.data.exportSuccess'))
  } catch (err) {
    emit('error', await resolveBlobError(err))
  } finally {
    isExporting.value = null
  }
}

async function handleImportFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || isImporting.value) return

  isImporting.value = true
  importResultMsg.value = ''
  try {
    const content = await file.text()
    const format = file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'html'
    const { data } = await http.post<{
      imported: number
      skippedDuplicates: number
      collectionsCreated: number
      invalidRows: number
    }>('/import/bookmarks', { format, content }, { timeout: 120_000 })
    const summary = t('settings.data.importSummary', {
      imported: data.imported,
      skipped: data.skippedDuplicates,
      collections: data.collectionsCreated,
    })
    importResultMsg.value = summary
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['bookmarks'] }),
      queryClient.invalidateQueries({ queryKey: ['bookmark-collections'] }),
      queryClient.invalidateQueries({ queryKey: ['bookmark-tags'] }),
    ])
    emit('success', summary)
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.error')))
  } finally {
    isImporting.value = false
  }
}

async function handleSaveBackupSettings() {
  if (isSavingBackup.value) return
  isSavingBackup.value = true
  try {
    const { data } = await http.put<BackupSettingsDto>('/backups/settings', {
      enabled: backupEnabled.value,
      keepLast: Math.max(1, Math.min(365, Number(backupKeepLast.value) || 30)),
    })
    backupEnabled.value = data.enabled
    backupKeepLast.value = data.keepLast
    emit('success', t('settings.data.backupSaved'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.error')))
  } finally {
    isSavingBackup.value = false
  }
}

async function handleRunBackupNow() {
  if (isRunningBackup.value) return
  isRunningBackup.value = true
  try {
    const { data } = await http.post<{ backedUpAt: string }>('/backups/run', undefined, {
      timeout: 120_000,
    })
    lastBackupAt.value = data.backedUpAt
    lastBackupError.value = null
    emit('success', t('settings.data.backupRunSuccess'))
  } catch (err) {
    const msg = getApiErrorMessage(err, t('common.error'))
    lastBackupError.value = msg
    emit('error', msg)
  } finally {
    isRunningBackup.value = false
  }
}

function formatDateTime(iso: string | null) {
  if (!iso) return '--'
  return new Date(iso).toLocaleString(locale.value === 'vi' ? 'vi-VN' : 'en-US')
}

onMounted(() => {
  void loadBackupSettings()
})
</script>

<template>
  <Card class="border-border/50">
    <CardHeader class="pb-3">
      <div class="flex items-center gap-2">
        <Database class="h-4 w-4 text-primary" />
        <CardTitle class="text-sm font-semibold">{{ t('settings.data.title') }}</CardTitle>
      </div>
      <CardDescription class="text-xs">
        {{ t('settings.data.desc') }}
      </CardDescription>
    </CardHeader>
    <CardContent class="space-y-4">
      <div class="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          class="h-8.5 text-xs gap-1.5"
          :disabled="isExporting !== null"
          @click="handleExport('json')"
        >
          <Loader2 v-if="isExporting === 'json'" class="h-3.5 w-3.5 animate-spin" />
          <Download v-else class="h-3.5 w-3.5" />
          <span>{{ t('settings.data.exportJson') }}</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          class="h-8.5 text-xs gap-1.5"
          :disabled="isExporting !== null"
          @click="handleExport('markdown-zip')"
        >
          <Loader2 v-if="isExporting === 'zip'" class="h-3.5 w-3.5 animate-spin" />
          <FileArchive v-else class="h-3.5 w-3.5" />
          <span>{{ t('settings.data.exportMarkdownZip') }}</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          class="h-8.5 text-xs gap-1.5"
          :disabled="isImporting"
          @click="importFileRef?.click()"
        >
          <Loader2 v-if="isImporting" class="h-3.5 w-3.5 animate-spin" />
          <Upload v-else class="h-3.5 w-3.5" />
          <span>{{ t('settings.data.importBookmarks') }}</span>
        </Button>
        <input
          ref="importFileRef"
          type="file"
          accept=".html,.htm,.csv"
          class="hidden"
          @change="handleImportFile"
        />
      </div>

      <p v-if="importResultMsg" class="text-xs text-emerald-600 dark:text-emerald-400">
        {{ importResultMsg }}
      </p>

      <div class="pt-3 border-t border-border/40 space-y-3">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <p class="text-xs font-semibold text-foreground">{{ t('settings.data.backupTitle') }}</p>
            <p class="text-[11px] text-muted-foreground">{{ t('settings.data.backupDesc') }}</p>
          </div>
          <div class="inline-flex items-center gap-2">
            <Checkbox
              id="backup-enabled-checkbox"
              :model-value="backupEnabled"
              @update:model-value="(val) => (backupEnabled = Boolean(val))"
            />
            <Label for="backup-enabled-checkbox" class="text-xs font-medium cursor-pointer">
              {{ backupEnabled ? t('settings.calendar.active') : t('settings.calendar.inactive') }}
            </Label>
          </div>
        </div>

        <div class="flex flex-wrap items-end gap-2.5">
          <div class="w-36 space-y-1">
            <Label for="backup-keep-last" class="text-xs">{{ t('settings.data.keepLastLabel') }}</Label>
            <Input
              id="backup-keep-last"
              v-model.number="backupKeepLast"
              type="number"
              min="1"
              max="365"
              class="h-8.5 text-xs"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="h-8.5 text-xs"
            :disabled="isSavingBackup"
            @click="handleSaveBackupSettings"
          >
            <Loader2 v-if="isSavingBackup" class="h-3.5 w-3.5 animate-spin mr-1" />
            <span>{{ t('common.save') }}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            class="h-8.5 text-xs gap-1.5"
            :disabled="isRunningBackup"
            @click="handleRunBackupNow"
          >
            <Loader2 v-if="isRunningBackup" class="h-3.5 w-3.5 animate-spin" />
            <CloudUpload v-else class="h-3.5 w-3.5" />
            <span>{{ t('settings.data.backupNow') }}</span>
          </Button>
        </div>

        <p class="text-[11px] text-muted-foreground">
          {{ t('settings.data.lastBackup') }}: {{ formatDateTime(lastBackupAt) }}
          <span v-if="lastBackupError" class="text-destructive ml-2">({{ lastBackupError }})</span>
        </p>
      </div>
    </CardContent>
  </Card>
</template>
