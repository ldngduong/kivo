<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth.store'
import { useWorkspaceStore } from '@/stores/workspace.store'
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-vue-next'
import EmailSettingsCard from '../components/EmailSettingsCard.vue'
import R2SettingsCard from '../components/R2SettingsCard.vue'
import FirecrawlSettingsCard from '../components/FirecrawlSettingsCard.vue'
import { getApiErrorMessage } from '@/lib/api/api-error'
import { getProviderSettings, type ProviderSettingsResponse } from '../api/settings.api'

const { t } = useI18n()
const authStore = useAuthStore()
const workspaceStore = useWorkspaceStore()

const isLoading = ref(true)
const settings = ref<ProviderSettingsResponse | null>(null)
const successMessage = ref('')
const errorMessage = ref('')

function showSuccess(msg: string) {
  successMessage.value = msg
  errorMessage.value = ''
  setTimeout(() => {
    if (successMessage.value === msg) successMessage.value = ''
  }, 4000)
}

function showError(msg: string) {
  errorMessage.value = msg
  successMessage.value = ''
}

async function fetchSettings() {
  try {
    isLoading.value = true
    settings.value = await getProviderSettings()
  } catch (err) {
    showError(getApiErrorMessage(err, t('settings.messages.loadFail')))
  } finally {
    isLoading.value = false
  }
}

watch(
  () => workspaceStore.currentWorkspaceId,
  (newId) => {
    if (newId) {
      fetchSettings()
    }
  },
)

onMounted(() => {
  fetchSettings()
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

    <div v-else class="flex-1 space-y-4 overflow-y-auto">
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
