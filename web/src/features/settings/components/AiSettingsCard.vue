<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2, RefreshCw, Sparkles, Trash2 } from 'lucide-vue-next'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { http } from '@/lib/api/http-client'
import { getApiErrorMessage } from '@/lib/api/api-error'
import {
  clearAiSettings,
  updateAiSettings,
  type AiProviderStatus,
  type ProviderSettingsResponse,
} from '../api/settings.api'

const props = defineProps<{
  aiSettings?: AiProviderStatus
}>()

const emit = defineEmits<{
  updated: [settings: ProviderSettingsResponse]
  success: [msg: string]
  error: [msg: string]
}>()

const { t } = useI18n()
const { confirm } = useConfirmDialog()

const enabled = ref(false)
const provider = ref<'openai' | 'anthropic' | 'ollama' | 'openai-compatible'>('openai')
const apiKey = ref('')
const baseUrl = ref('')
const model = ref('')
const isSaving = ref(false)
const isClearing = ref(false)
const isReindexing = ref(false)

watch(
  () => props.aiSettings,
  (val) => {
    if (!val) return
    enabled.value = val.enabled
    if (
      val.provider === 'openai' ||
      val.provider === 'anthropic' ||
      val.provider === 'ollama' ||
      val.provider === 'openai-compatible'
    ) {
      provider.value = val.provider
    }
    baseUrl.value = val.baseUrl || ''
    model.value = val.model || ''
  },
  { immediate: true },
)

async function handleSave() {
  if (isSaving.value) return
  isSaving.value = true
  try {
    const updated = await updateAiSettings({
      provider: provider.value,
      ...(apiKey.value.trim() ? { apiKey: apiKey.value.trim() } : {}),
      baseUrl: baseUrl.value.trim(),
      model: model.value.trim(),
      enabled: enabled.value,
    })
    apiKey.value = ''
    emit('updated', updated)
    emit('success', t('settings.ai.savedSuccess'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.error')))
  } finally {
    isSaving.value = false
  }
}

async function handleClear() {
  if (isClearing.value) return
  const confirmed = await confirm({
    title: t('settings.ai.title'),
    description: t('settings.ai.clearConfirm'),
    confirmLabel: t('common.delete'),
    variant: 'destructive',
  })
  if (!confirmed) return
  isClearing.value = true
  try {
    const updated = await clearAiSettings()
    apiKey.value = ''
    baseUrl.value = ''
    model.value = ''
    enabled.value = false
    emit('updated', updated)
    emit('success', t('settings.ai.clearedSuccess'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.error')))
  } finally {
    isClearing.value = false
  }
}

async function handleReindex() {
  if (isReindexing.value) return
  isReindexing.value = true
  try {
    const { data } = await http.post<{ indexed: number; skippedUnchanged: number }>(
      '/ai/reindex',
      undefined,
      { timeout: 120_000 },
    )
    emit(
      'success',
      t('settings.ai.reindexSuccess', {
        indexed: data.indexed,
        skipped: data.skippedUnchanged,
      }),
    )
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.error')))
  } finally {
    isReindexing.value = false
  }
}
</script>

<template>
  <Card class="border-border/50">
    <CardHeader class="pb-3">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2">
          <Sparkles class="h-4 w-4 text-primary" />
          <CardTitle class="text-sm font-semibold">{{ t('settings.ai.title') }}</CardTitle>
        </div>
        <span
          class="text-[11px] font-medium px-2 py-0.5 rounded-full"
          :class="
            aiSettings?.enabled
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
              : aiSettings?.configured
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'bg-muted text-muted-foreground'
          "
        >
          {{
            aiSettings?.enabled
              ? t('settings.status.connected')
              : aiSettings?.configured
                ? t('settings.ai.paused')
                : t('settings.status.notConfigured')
          }}
        </span>
      </div>
      <CardDescription class="text-xs">
        {{ t('settings.ai.desc') }}
      </CardDescription>
    </CardHeader>
    <CardContent class="space-y-3">
      <div class="inline-flex items-center gap-2">
        <Checkbox
          id="ai-enabled-checkbox"
          :model-value="enabled"
          @update:model-value="(val) => (enabled = Boolean(val))"
        />
        <Label for="ai-enabled-checkbox" class="text-xs font-medium cursor-pointer">
          {{ t('settings.ai.enableLabel') }}
        </Label>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="space-y-1">
          <Label for="ai-provider-select" class="text-xs">{{ t('settings.ai.providerLabel') }}</Label>
          <Select v-model="provider">
            <SelectTrigger id="ai-provider-select" class="h-8.5 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="openai">OpenAI</SelectItem>
              <SelectItem value="anthropic">Anthropic (Claude)</SelectItem>
              <SelectItem value="ollama">Ollama (Local)</SelectItem>
              <SelectItem value="openai-compatible">OpenAI-Compatible</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div class="space-y-1">
          <Label for="ai-model-input" class="text-xs">{{ t('settings.ai.modelLabel') }}</Label>
          <Input
            id="ai-model-input"
            v-model="model"
            :placeholder="provider === 'ollama' ? 'llama3.2' : provider === 'anthropic' ? 'claude-3-5-haiku-latest' : 'gpt-4o-mini'"
            class="h-8.5 text-xs"
          />
        </div>

        <div class="space-y-1">
          <Label for="ai-apikey-input" class="text-xs">
            {{ t('settings.ai.apiKeyLabel') }}
            <span v-if="aiSettings?.hint" class="text-muted-foreground ml-1">({{ aiSettings.hint }})</span>
          </Label>
          <Input
            id="ai-apikey-input"
            v-model="apiKey"
            type="password"
            :placeholder="provider === 'ollama' ? t('settings.ai.apiKeyOptionalOllama') : 'sk-...'"
            class="h-8.5 text-xs"
          />
        </div>

        <div class="space-y-1">
          <Label for="ai-baseurl-input" class="text-xs">{{ t('settings.ai.baseUrlLabel') }}</Label>
          <Input
            id="ai-baseurl-input"
            v-model="baseUrl"
            :placeholder="provider === 'ollama' ? 'http://127.0.0.1:11434' : 'https://api.openai.com/v1'"
            class="h-8.5 text-xs"
          />
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2 pt-1">
        <Button type="button" size="sm" class="h-8.5 text-xs" :disabled="isSaving" @click="handleSave">
          <Loader2 v-if="isSaving" class="h-3.5 w-3.5 animate-spin mr-1" />
          <span>{{ t('settings.actions.save') }}</span>
        </Button>

        <Button
          v-if="aiSettings?.enabled && aiSettings?.provider !== 'anthropic'"
          type="button"
          variant="outline"
          size="sm"
          class="h-8.5 text-xs gap-1.5"
          :disabled="isReindexing"
          @click="handleReindex"
        >
          <Loader2 v-if="isReindexing" class="h-3.5 w-3.5 animate-spin" />
          <RefreshCw v-else class="h-3.5 w-3.5" />
          <span>{{ t('settings.ai.reindexButton') }}</span>
        </Button>

        <Button
          v-if="aiSettings?.configured"
          type="button"
          variant="ghost"
          size="sm"
          class="h-8.5 text-xs gap-1 text-destructive hover:text-destructive"
          :disabled="isClearing"
          @click="handleClear"
        >
          <Trash2 class="h-3.5 w-3.5" />
          <span>{{ t('common.delete') }}</span>
        </Button>
      </div>
    </CardContent>
  </Card>
</template>
