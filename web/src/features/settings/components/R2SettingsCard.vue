<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import ProviderCardShell from './ProviderCardShell.vue'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { getApiErrorMessage } from '@/lib/api/api-error'
import {
  clearR2Settings,
  updateR2Settings,
  type ProviderSettingsResponse,
} from '../api/settings.api'

const props = defineProps<{
  r2Settings?: ProviderSettingsResponse['r2']
}>()

const emit = defineEmits<{
  updated: [settings: ProviderSettingsResponse]
  success: [message: string]
  error: [message: string]
}>()

const { t } = useI18n()
const { confirm } = useConfirmDialog()

const isSaving = ref(false)
const isClearing = ref(false)
const accountId = ref('')
const accessKeyId = ref('')
const secretAccessKey = ref('')
const bucket = ref('')
const publicBaseUrl = ref('')

watch(
  () => props.r2Settings,
  (r2) => {
    if (r2) {
      bucket.value = r2.bucket || ''
      publicBaseUrl.value = r2.publicBaseUrl || ''
    }
  },
  { immediate: true },
)

async function handleSave() {
  try {
    isSaving.value = true
    const payload: Record<string, string> = {}
    if (accountId.value.trim()) payload.accountId = accountId.value.trim()
    if (accessKeyId.value.trim()) payload.accessKeyId = accessKeyId.value.trim()
    if (secretAccessKey.value.trim()) payload.secretAccessKey = secretAccessKey.value.trim()
    if (bucket.value.trim()) payload.bucket = bucket.value.trim()
    payload.publicBaseUrl = publicBaseUrl.value.trim()

    const updated = await updateR2Settings(payload)
    accountId.value = ''
    accessKeyId.value = ''
    secretAccessKey.value = ''
    emit('updated', updated)
    emit('success', t('settings.messages.saveR2Success'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.unknownError')))
  } finally {
    isSaving.value = false
  }
}

async function handleClear() {
  const confirmed = await confirm({
    title: t('settings.r2.title'),
    description: t('settings.r2.confirmRestore'),
    confirmLabel: t('common.confirm'),
    variant: 'destructive',
  })
  if (!confirmed) return
  try {
    isClearing.value = true
    const updated = await clearR2Settings()
    accountId.value = ''
    accessKeyId.value = ''
    secretAccessKey.value = ''
    bucket.value = updated.r2.bucket || ''
    publicBaseUrl.value = updated.r2.publicBaseUrl || ''
    emit('updated', updated)
    emit('success', t('settings.messages.restoreR2Success'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.unknownError')))
  } finally {
    isClearing.value = false
  }
}
</script>

<template>
  <ProviderCardShell
    :title="t('settings.r2.title')"
    :description="t('settings.r2.description')"
    :configured="r2Settings?.configured"
    :source="r2Settings?.source"
    :is-saving="isSaving"
    :is-clearing="isClearing"
    :save-label="t('settings.r2.saveButton')"
    @save="handleSave"
    @clear="handleClear"
  >
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div class="space-y-1.5">
        <Label for="r2-account-id" class="text-xs font-medium">{{ t('settings.r2.accountIdLabel') }}</Label>
        <Input
          id="r2-account-id"
          v-model="accountId"
          :placeholder="r2Settings?.accountIdHint || 'd23ec7c1f...'"
          class="h-9 text-xs rounded-lg bg-background"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="r2-bucket" class="text-xs font-medium">{{ t('settings.r2.bucketLabel') }}</Label>
        <Input
          id="r2-bucket"
          v-model="bucket"
          placeholder="kivo"
          class="h-9 text-xs rounded-lg bg-background"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="r2-access-key" class="text-xs font-medium">{{ t('settings.r2.accessKeyLabel') }}</Label>
        <Input
          id="r2-access-key"
          v-model="accessKeyId"
          :placeholder="r2Settings?.accessKeyIdHint || 'Access key...'"
          class="h-9 text-xs rounded-lg bg-background"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="r2-secret-key" class="text-xs font-medium">{{ t('settings.r2.secretKeyLabel') }}</Label>
        <Input
          id="r2-secret-key"
          type="password"
          v-model="secretAccessKey"
          :placeholder="r2Settings?.hint || '••••••••••••••••••••'"
          class="h-9 text-xs rounded-lg bg-background"
        />
      </div>

      <div class="space-y-1.5 sm:col-span-2">
        <Label for="r2-public-url" class="text-xs font-medium">{{ t('settings.r2.publicUrlLabel') }}</Label>
        <Input
          id="r2-public-url"
          v-model="publicBaseUrl"
          placeholder="https://pub-xxxx.r2.dev"
          class="h-9 text-xs rounded-lg bg-background"
        />
        <p class="text-[11px] text-muted-foreground">
          {{ t('settings.r2.publicUrlHelp') }}
        </p>
      </div>
    </div>
  </ProviderCardShell>
</template>
