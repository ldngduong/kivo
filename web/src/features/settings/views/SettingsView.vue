<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth.store'
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-vue-next'
import AccountSettingsCard from '../components/AccountSettingsCard.vue'
import ActiveSessionsCard from '../components/ActiveSessionsCard.vue'
import ApiTokensCard from '../components/ApiTokensCard.vue'
import CalendarFeedCard from '../components/CalendarFeedCard.vue'
import DataPortabilityCard from '../components/DataPortabilityCard.vue'
import AiSettingsCard from '../components/AiSettingsCard.vue'
import EmailSettingsCard from '../components/EmailSettingsCard.vue'
import R2SettingsCard from '../components/R2SettingsCard.vue'
import FirecrawlSettingsCard from '../components/FirecrawlSettingsCard.vue'
import { getApiErrorMessage } from '@/lib/api/api-error'
import { getProviderSettings, type ProviderSettingsResponse } from '../api/settings.api'

const { t } = useI18n()
const authStore = useAuthStore()

const isLoading = ref(true)
const settings = ref<ProviderSettingsResponse | null>(null)
const successMessage = ref('')
const errorMessage = ref('')
let successTimer: ReturnType<typeof setTimeout> | null = null
let fetchSeq = 0

function clearSuccessTimer() {
  if (successTimer !== null) {
    clearTimeout(successTimer)
    successTimer = null
  }
}

function showSuccess(msg: string) {
  clearSuccessTimer()
  successMessage.value = msg
  errorMessage.value = ''
  successTimer = setTimeout(() => {
    if (successMessage.value === msg) successMessage.value = ''
    successTimer = null
  }, 4000)
}

function showError(msg: string) {
  clearSuccessTimer()
  errorMessage.value = msg
  successMessage.value = ''
}

async function fetchSettings() {
  const seq = ++fetchSeq
  try {
    isLoading.value = true
    const data = await getProviderSettings()
    if (seq !== fetchSeq) return
    settings.value = data
  } catch (err) {
    if (seq !== fetchSeq) return
    showError(getApiErrorMessage(err, t('settings.messages.loadFail')))
  } finally {
    if (seq === fetchSeq) {
      isLoading.value = false
    }
  }
}

onMounted(() => {
  fetchSettings()
})

onUnmounted(() => {
  fetchSeq += 1
  clearSuccessTimer()
})
</script>

<template>
  <div class="h-full flex flex-col space-y-4 select-none w-full">
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-border/30 flex-shrink-0">
      <div>
        <h1 class="text-lg sm:text-xl font-bold tracking-tight text-foreground">
          {{ t('settings.title') }}
        </h1>
        <p class="text-xs text-muted-foreground mt-0.5">
          {{ t('settings.subtitle') }}
        </p>
      </div>
    </div>

    <div
      v-if="successMessage"
      class="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-2 flex-shrink-0"
    >
      <CheckCircle2 class="h-4 w-4 shrink-0" />
      <span>{{ successMessage }}</span>
    </div>

    <div
      v-if="errorMessage"
      class="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2 flex-shrink-0"
    >
      <AlertCircle class="h-4 w-4 shrink-0" />
      <span>{{ errorMessage }}</span>
    </div>

    <div v-if="isLoading" class="flex-1 flex items-center justify-center">
      <div class="flex items-center gap-2.5 text-sm text-muted-foreground">
        <Loader2 class="h-5 w-5 animate-spin text-primary" />
        <span>{{ t('common.loading') }}</span>
      </div>
    </div>

    <div v-else class="flex-1 space-y-4 overflow-y-auto pb-6">
      <AccountSettingsCard @success="showSuccess" @error="showError" />

      <ActiveSessionsCard @success="showSuccess" @error="showError" />

      <ApiTokensCard @success="showSuccess" @error="showError" />

      <CalendarFeedCard @success="showSuccess" @error="showError" />

      <DataPortabilityCard @success="showSuccess" @error="showError" />

      <AiSettingsCard
        :ai-settings="settings?.ai"
        @updated="(updated) => (settings = updated)"
        @success="showSuccess"
        @error="showError"
      />

      <EmailSettingsCard
        :email-settings="settings?.email"
        :user-email="authStore.user?.email"
        @updated="(updated) => (settings = updated)"
        @success="showSuccess"
        @error="showError"
      />

      <R2SettingsCard
        :r2-settings="settings?.r2"
        @updated="(updated) => (settings = updated)"
        @success="showSuccess"
        @error="showError"
      />

      <FirecrawlSettingsCard
        :firecrawl-settings="settings?.firecrawl"
        @updated="(updated) => (settings = updated)"
        @success="showSuccess"
        @error="showError"
      />
    </div>
  </div>
</template>
