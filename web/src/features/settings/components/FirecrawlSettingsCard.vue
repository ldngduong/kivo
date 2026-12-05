<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2, Send } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import ProviderCardShell from './ProviderCardShell.vue'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { getApiErrorMessage } from '@/lib/api/api-error'
import {
  clearFirecrawlSettings,
  testFirecrawl,
  updateFirecrawlSettings,
  type ProviderSettingsResponse,
} from '../api/settings.api'

const props = defineProps<{
  firecrawlSettings?: ProviderSettingsResponse['firecrawl']
}>()

const emit = defineEmits<{
  updated: [settings: ProviderSettingsResponse]
  success: [message: string]
  error: [message: string]
}>()

const { t } = useI18n()
const { confirm } = useConfirmDialog()

const isSaving = ref(false)
const isTesting = ref(false)
const isClearing = ref(false)
const apiKey = ref('')
const apiUrl = ref('')
const testUrl = ref('')

watch(
  () => props.firecrawlSettings,
  (firecrawl) => {
    apiUrl.value = firecrawl?.apiUrl || ''
  },
  { immediate: true },
)

async function handleSave() {
  if (!apiKey.value.trim() && !props.firecrawlSettings?.configured) {
    emit('error', t('settings.firecrawl.apiKeyRequired'))
    return
  }
  try {
    isSaving.value = true
    const updated = await updateFirecrawlSettings({
      apiKey: apiKey.value.trim() || undefined,
      apiUrl: apiUrl.value.trim(),
    })
    apiKey.value = ''
    emit('updated', updated)
    emit('success', t('settings.messages.saveFirecrawlSuccess'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.unknownError')))
  } finally {
    isSaving.value = false
  }
}

async function handleClear() {
  const confirmed = await confirm({
    title: t('settings.firecrawl.title'),
    description: t('settings.firecrawl.confirmRestore'),
    confirmLabel: t('common.confirm'),
    variant: 'destructive',
  })
  if (!confirmed) return
  try {
    isClearing.value = true
    const updated = await clearFirecrawlSettings()
    apiKey.value = ''
    apiUrl.value = updated.firecrawl?.apiUrl || ''
    emit('updated', updated)
    emit('success', t('settings.messages.restoreFirecrawlSuccess'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.unknownError')))
  } finally {
    isClearing.value = false
  }
}

async function handleTest() {
  try {
    isTesting.value = true
    const res = await testFirecrawl(testUrl.value.trim() || undefined)
    if (res.delivered) {
      emit('success', t('settings.messages.testFirecrawlSuccess'))
    } else {
      emit(
        'error',
        `${t('settings.messages.testFirecrawlFail')}${res.message ? `: ${res.message}` : ''}`,
      )
    }
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('settings.messages.testFirecrawlFail')))
  } finally {
    isTesting.value = false
  }
}
</script>

<template>
  <ProviderCardShell
    :title="t('settings.firecrawl.title')"
    :description="t('settings.firecrawl.description')"
    :configured="firecrawlSettings?.configured"
    :source="firecrawlSettings?.source"
    :is-saving="isSaving"
    :is-clearing="isClearing"
    :save-label="t('settings.firecrawl.saveButton')"
    @save="handleSave"
    @clear="handleClear"
  >
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div class="space-y-1.5">
        <Label for="firecrawl-api-key" class="text-xs font-medium">{{ t('settings.firecrawl.apiKeyLabel') }}</Label>
        <Input
          id="firecrawl-api-key"
          type="password"
          v-model="apiKey"
          :placeholder="firecrawlSettings?.hint || 'fc-...'"
          class="h-9 text-xs rounded-lg bg-background"
        />
        <p class="text-[11px] text-muted-foreground">
          {{ t('settings.firecrawl.apiKeyHelp') }}
        </p>
      </div>

      <div class="space-y-1.5">
        <Label for="firecrawl-api-url" class="text-xs font-medium">{{ t('settings.firecrawl.apiUrlLabel') }}</Label>
        <Input
          id="firecrawl-api-url"
          v-model="apiUrl"
          :placeholder="t('settings.firecrawl.apiUrlPlaceholder')"
          class="h-9 text-xs rounded-lg bg-background"
        />
        <p class="text-[11px] text-muted-foreground">
          {{ t('settings.firecrawl.apiUrlHelp') }}
        </p>
      </div>
    </div>

    <div class="rounded-lg bg-card p-3 border border-border/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div class="space-y-0.5 flex-1">
        <p class="text-xs font-semibold text-foreground">{{ t('settings.firecrawl.testTitle') }}</p>
        <p class="text-[11px] text-muted-foreground">
          {{ t('settings.firecrawl.testDesc') }}
        </p>
      </div>
      <div class="flex items-center gap-2 w-full sm:w-auto">
        <Input
          v-model="testUrl"
          :placeholder="t('settings.firecrawl.testUrlPlaceholder')"
          class="h-8 text-xs rounded-lg bg-background flex-1 sm:flex-none sm:w-48"
        />
        <Button
          type="button"
          variant="outline"
          class="h-8 text-xs font-semibold rounded-lg shrink-0 gap-1.5"
          :disabled="isTesting || !firecrawlSettings?.configured"
          @click="handleTest"
        >
          <Loader2 v-if="isTesting" class="h-3.5 w-3.5 animate-spin" />
          <Send v-else class="h-3.5 w-3.5" />
          <span>{{ t('settings.firecrawl.testButton') }}</span>
        </Button>
      </div>
    </div>
  </ProviderCardShell>
</template>
