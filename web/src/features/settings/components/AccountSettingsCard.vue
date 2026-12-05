<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2, KeyRound, Save, User as UserIcon } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import TimezoneCombobox from '@/components/common/TimezoneCombobox.vue'
import { useAuthStore } from '@/stores/auth.store'
import { useUiStore } from '@/stores/ui.store'
import { changePasswordApi, updateMeApi } from '@/features/auth/api/auth.api'
import { getApiErrorMessage } from '@/lib/api/api-error'

const emit = defineEmits<{
  success: [message: string]
  error: [message: string]
}>()

const { t, locale } = useI18n()
const authStore = useAuthStore()
const uiStore = useUiStore()

const displayName = ref('')
const timezone = ref('UTC')
const preferredLocale = ref<'vi' | 'en'>('vi')
const isSavingProfile = ref(false)

const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const isChangingPassword = ref(false)

watch(
  () => authStore.user,
  (user) => {
    if (user) {
      displayName.value = user.displayName || ''
      timezone.value = user.timezone || 'UTC'
      preferredLocale.value = user.preferredLocale === 'en' ? 'en' : 'vi'
    }
  },
  { immediate: true },
)

async function handleSaveProfile() {
  if (!displayName.value.trim()) {
    emit('error', t('settings.account.nameRequired'))
    return
  }
  try {
    isSavingProfile.value = true
    const updated = await updateMeApi({
      displayName: displayName.value.trim(),
      timezone: timezone.value,
      preferredLocale: preferredLocale.value,
    })
    authStore.setUser(updated)
    locale.value = preferredLocale.value
    uiStore.changeLocale(preferredLocale.value)
    emit('success', t('settings.account.profileSaved'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.unknownError')))
  } finally {
    isSavingProfile.value = false
  }
}

async function handleChangePassword() {
  if (!currentPassword.value || !newPassword.value) {
    emit('error', t('settings.account.passwordRequired'))
    return
  }
  if (newPassword.value.length < 12) {
    emit('error', t('auth.minPassword'))
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    emit('error', t('settings.account.passwordMismatch'))
    return
  }

  try {
    isChangingPassword.value = true
    await changePasswordApi({
      currentPassword: currentPassword.value,
      newPassword: newPassword.value,
    })
    currentPassword.value = ''
    newPassword.value = ''
    confirmPassword.value = ''
    emit('success', t('settings.account.passwordChanged'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.unknownError')))
  } finally {
    isChangingPassword.value = false
  }
}
</script>

<template>
  <section class="rounded-xl border border-border/50 bg-card/40 p-4 sm:p-5 space-y-5">
    <div class="flex items-start justify-between gap-3">
      <div class="space-y-0.5">
        <h2 class="text-sm font-semibold text-foreground flex items-center gap-2">
          <UserIcon class="h-4 w-4 text-primary" />
          <span>{{ t('settings.account.title') }}</span>
        </h2>
        <p class="text-xs text-muted-foreground">
          {{ t('settings.account.description') }}
        </p>
      </div>
    </div>

    <!-- Hồ sơ tài khoản -->
    <form class="space-y-3" @submit.prevent="handleSaveProfile">
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="space-y-1.5">
          <Label for="account-email" class="text-xs font-medium">Email</Label>
          <Input
            id="account-email"
            :model-value="authStore.user?.email || ''"
            disabled
            class="h-9 text-xs rounded-lg bg-muted/40"
          />
        </div>

        <div class="space-y-1.5">
          <Label for="account-name" class="text-xs font-medium">
            {{ t('auth.fullName') }}
          </Label>
          <Input
            id="account-name"
            v-model="displayName"
            maxlength="80"
            class="h-9 text-xs rounded-lg bg-background"
          />
        </div>

        <div class="space-y-1.5">
          <Label class="text-xs font-medium">{{ t('auth.timezone') }}</Label>
          <TimezoneCombobox v-model="timezone" :disabled="isSavingProfile" />
        </div>

        <div class="space-y-1.5">
          <Label class="text-xs font-medium">
            {{ t('settings.account.emailLanguage') }}
          </Label>
          <Select v-model="preferredLocale">
            <SelectTrigger class="h-9 text-xs rounded-lg bg-background w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="vi" class="text-xs">Tiếng Việt</SelectItem>
              <SelectItem value="en" class="text-xs">English</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div class="flex justify-end">
        <Button
          type="submit"
          size="sm"
          class="h-8.5 text-xs font-semibold rounded-lg gap-1.5"
          :disabled="isSavingProfile"
        >
          <Loader2 v-if="isSavingProfile" class="h-3.5 w-3.5 animate-spin" />
          <Save v-else class="h-3.5 w-3.5" />
          <span>{{ t('settings.account.saveProfile') }}</span>
        </Button>
      </div>
    </form>

    <!-- Đổi mật khẩu -->
    <div class="border-t border-border/40 pt-4 space-y-3">
      <div class="space-y-0.5">
        <h3 class="text-xs font-semibold text-foreground flex items-center gap-1.5">
          <KeyRound class="h-3.5 w-3.5 text-muted-foreground" />
          <span>{{ t('settings.account.changePasswordTitle') }}</span>
        </h3>
        <p class="text-[11px] text-muted-foreground">
          {{ t('settings.account.changePasswordDesc') }}
        </p>
      </div>

      <form class="space-y-3" @submit.prevent="handleChangePassword">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="space-y-1.5">
            <Label for="current-password" class="text-xs font-medium">
              {{ t('settings.account.currentPassword') }}
            </Label>
            <Input
              id="current-password"
              v-model="currentPassword"
              type="password"
              autocomplete="current-password"
              placeholder="••••••••••••"
              class="h-9 text-xs rounded-lg bg-background"
            />
          </div>

          <div class="space-y-1.5">
            <Label for="new-password" class="text-xs font-medium">
              {{ t('settings.account.newPassword') }}
            </Label>
            <Input
              id="new-password"
              v-model="newPassword"
              type="password"
              autocomplete="new-password"
              :placeholder="t('auth.minPasswordPlaceholder')"
              class="h-9 text-xs rounded-lg bg-background"
            />
          </div>

          <div class="space-y-1.5">
            <Label for="confirm-new-password" class="text-xs font-medium">
              {{ t('auth.confirmPassword') }}
            </Label>
            <Input
              id="confirm-new-password"
              v-model="confirmPassword"
              type="password"
              autocomplete="new-password"
              :placeholder="t('auth.confirmPasswordPlaceholder')"
              class="h-9 text-xs rounded-lg bg-background"
            />
          </div>
        </div>

        <div class="flex justify-end">
          <Button
            type="submit"
            variant="outline"
            size="sm"
            class="h-8.5 text-xs font-semibold rounded-lg gap-1.5"
            :disabled="isChangingPassword"
          >
            <Loader2 v-if="isChangingPassword" class="h-3.5 w-3.5 animate-spin" />
            <KeyRound v-else class="h-3.5 w-3.5" />
            <span>{{ t('settings.account.updatePassword') }}</span>
          </Button>
        </div>
      </form>
    </div>
  </section>
</template>
