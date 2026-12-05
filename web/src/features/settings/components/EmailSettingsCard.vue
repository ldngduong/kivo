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
  clearProviderSettings,
  testEmail,
  updateEmailSettings,
  type ProviderSettingsResponse,
} from '../api/settings.api'

const props = defineProps<{
  emailSettings?: ProviderSettingsResponse['email']
  userEmail?: string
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
const resendApiKey = ref('')
const mailFrom = ref('')
const notificationEmail = ref('')

watch(
  () => props.emailSettings,
  (email) => {
    if (email) {
      mailFrom.value = email.from || ''
      notificationEmail.value = email.notificationEmail || ''
    }
  },
  { immediate: true },
)

async function handleSave() {
  try {
    isSaving.value = true
    const payload: { apiKey?: string; from?: string; notificationEmail?: string | null } = {}
    if (resendApiKey.value.trim()) payload.apiKey = resendApiKey.value.trim()
    if (mailFrom.value.trim()) payload.from = mailFrom.value.trim()
    payload.notificationEmail = notificationEmail.value.trim() || null

    const updated = await updateEmailSettings(payload)
    resendApiKey.value = ''
    emit('updated', updated)
    emit('success', t('settings.messages.saveEmailSuccess'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.unknownError')))
  } finally {
    isSaving.value = false
  }
}

async function handleTest() {
  try {
    isTesting.value = true
    const res = await testEmail()
    if (res.delivered) {
      emit('success', res.message || t('settings.messages.testEmailSuccess'))
    } else {
      emit('error', res.message || t('settings.messages.testEmailFail'))
    }
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('settings.messages.testEmailFail')))
  } finally {
    isTesting.value = false
  }
}

async function handleClear() {
  const confirmed = await confirm({
    title: t('settings.email.title'),
    description: t('settings.email.confirmRestore'),
    confirmLabel: t('common.confirm'),
    variant: 'destructive',
  })
  if (!confirmed) return
  try {
    isClearing.value = true
    const updated = await clearProviderSettings('email')
    resendApiKey.value = ''
    mailFrom.value = updated.email?.from || ''
    notificationEmail.value = updated.email?.notificationEmail || ''
    emit('updated', updated)
    emit('success', t('settings.messages.restoreEmailSuccess'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.unknownError')))
  } finally {
    isClearing.value = false
  }
}
</script>

<template>
  <ProviderCardShell
    :title="t('settings.email.title')"
    :description="t('settings.email.description')"
    :configured="emailSettings?.configured"
    :source="emailSettings?.source"
    :is-saving="isSaving"
    :is-clearing="isClearing"
    :save-label="t('settings.email.saveButton')"
    @save="handleSave"
    @clear="handleClear"
  >
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div class="space-y-1.5">
        <Label for="resend-key" class="text-xs font-medium">{{ t('settings.email.apiKeyLabel') }}</Label>
        <Input
          id="resend-key"
          type="password"
          v-model="resendApiKey"
          :placeholder="emailSettings?.hint || 're_...'"
          class="h-9 text-xs rounded-lg bg-background"
        />
      </div>

      <div class="space-y-1.5">
        <Label for="mail-from" class="text-xs font-medium">{{ t('settings.email.fromLabel') }}</Label>
        <Input
          id="mail-from"
          v-model="mailFrom"
          :placeholder="t('settings.email.fromPlaceholder')"
          class="h-9 text-xs rounded-lg bg-background"
        />
      </div>
    </div>

    <div class="space-y-1.5">
      <Label for="notification-email" class="text-xs font-medium">{{ t('settings.email.notificationEmailLabel') }}</Label>
      <Input
        id="notification-email"
        type="email"
        v-model="notificationEmail"
        :placeholder="t('settings.email.notificationEmailPlaceholder', { email: userEmail || 'owner@example.com' })"
        class="h-9 text-xs rounded-lg bg-background"
      />
      <p class="text-[11px] text-muted-foreground">
        {{ t('settings.email.notificationEmailHelp', { email: userEmail || '' }) }}
      </p>
    </div>

    <div class="rounded-lg bg-card p-3 border border-border/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <p class="text-xs font-semibold text-foreground">{{ t('settings.email.testTitle') }}</p>
        <p class="text-[11px] text-muted-foreground mt-0.5">
          {{ t('settings.email.testDesc') }}
          <span class="font-medium text-foreground">({{ notificationEmail.trim() || userEmail || '' }})</span>
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        class="h-8 text-xs font-semibold rounded-lg shrink-0 gap-1.5"
        :disabled="isTesting || !emailSettings?.configured"
        @click="handleTest"
      >
        <Loader2 v-if="isTesting" class="h-3.5 w-3.5 animate-spin" />
        <Send v-else class="h-3.5 w-3.5" />
        <span>{{ t('settings.email.testButton') }}</span>
      </Button>
    </div>
  </ProviderCardShell>
</template>
