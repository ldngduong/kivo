<script setup lang="ts">
import { ref, computed, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { Loader2, ShieldCheck } from 'lucide-vue-next'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import TimezoneCombobox from '@/components/common/TimezoneCombobox.vue'

import { useAuthStore } from '@/stores/auth.store'
import { setupApi } from '../api/auth.api'
import { createSetupSchema } from '../schemas/setup.schema'
import { ApiError } from '@/lib/api/api-error'

const router = useRouter()
const authStore = useAuthStore()
const { t } = useI18n()

const serverError = ref<string | null>(null)
let redirectTimer: ReturnType<typeof setTimeout> | null = null

onUnmounted(() => {
  if (redirectTimer !== null) {
    clearTimeout(redirectTimer)
    redirectTimer = null
  }
})

// Tự động nhận diện múi giờ của máy người dùng
const detectedTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Bangkok'
const validationSchema = computed(() => toTypedSchema(createSetupSchema(t)))

const { handleSubmit, defineField, errors, isSubmitting } = useForm({
  validationSchema,
  initialValues: {
    displayName: '',
    email: '',
    password: '',
    confirmPassword: '',
    timezone: detectedTimezone,
    setupToken: '',
  },
})

const [displayName, displayNameAttrs] = defineField('displayName')
const [email, emailAttrs] = defineField('email')
const [password, passwordAttrs] = defineField('password')
const [confirmPassword, confirmPasswordAttrs] = defineField('confirmPassword')
const [timezone] = defineField('timezone')
const [setupToken, setupTokenAttrs] = defineField('setupToken')

const onSubmit = handleSubmit(async (values) => {
  serverError.value = null

  try {
    const user = await setupApi({
      displayName: values.displayName,
      email: values.email,
      password: values.password,
      timezone: values.timezone,
      ...(values.setupToken?.trim() ? { setupToken: values.setupToken.trim() } : {}),
    })

    // Cập nhật trạng thái vào Pinia
    authStore.setInstalled(true)
    authStore.setUser(user)

    // Tạo tài khoản thành công -> Đưa thẳng vào Workspace Dashboard
    await router.replace('/')
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code === 'INSTALL_COMPLETED') {
        authStore.setInstalled(true)
        serverError.value = t('auth.installCompleted')
        redirectTimer = setTimeout(() => {
          void router.replace('/login')
        }, 2000)
      } else {
        serverError.value = error.message || t('auth.setupFailed')
      }
    } else {
      serverError.value = t('common.networkError')
    }
  }
})
</script>

<template>
  <main class="relative min-h-dvh w-full flex items-center justify-center p-4 overflow-x-hidden">
    <!-- Khóa background trong container fixed chống tràn -->
    <div class="fixed inset-0 overflow-hidden pointer-events-none">
      <div
        class="absolute inset-0 bg-cover bg-center bg-no-repeat scale-105"
        style="background-image: url('/bg.jpg')"
      />
      <div class="absolute inset-0 bg-black/55 backdrop-blur-[3px]" />
    </div>

    <!-- Card Cài đặt căn giữa -->
    <Card class="relative z-10 w-full max-w-lg my-auto border-border/60 bg-card/90 backdrop-blur-md shadow-2xl">
      <CardHeader class="space-y-1 text-center">
        <CardTitle class="text-2xl font-bold tracking-tight text-foreground">
          kivo.
        </CardTitle>
        <p class="text-xs text-muted-foreground">
          {{ t('auth.setupTitle') }}
        </p>
      </CardHeader>

      <CardContent>
        <div
          v-if="serverError"
          role="alert"
          class="mb-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {{ serverError }}
        </div>

        <form @submit.prevent="onSubmit" class="space-y-3.5">
          <!-- Tên hiển thị -->
          <div class="space-y-2">
            <Label for="displayName">{{ t('auth.fullName') }}</Label>
            <Input
              id="displayName"
              :placeholder="t('auth.fullNamePlaceholder')"
              v-model="displayName"
              v-bind="displayNameAttrs"
              autocomplete="name"
              :disabled="isSubmitting"
              :class="{ 'border-destructive focus-visible:ring-destructive': errors.displayName }"
            />
            <p v-if="errors.displayName" class="text-xs text-destructive">
              {{ errors.displayName }}
            </p>
          </div>

          <!-- Email đăng nhập -->
          <div class="space-y-2">
            <Label for="email">Email</Label>
            <Input
              id="email"
              type="email"
              placeholder="owner@example.com"
              v-model="email"
              v-bind="emailAttrs"
              autocomplete="email"
              :disabled="isSubmitting"
              :class="{ 'border-destructive focus-visible:ring-destructive': errors.email }"
            />
            <p v-if="errors.email" class="text-xs text-destructive">
              {{ errors.email }}
            </p>
          </div>

          <!-- Mật khẩu -->
          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <Label for="password">{{ t('auth.password') }}</Label>
              <span class="text-[11px] text-muted-foreground flex items-center gap-1">
                <ShieldCheck class="h-3 w-3" />
                {{ t('auth.minPassword') }}
              </span>
            </div>
            <Input
              id="password"
              type="password"
              :placeholder="t('auth.minPasswordPlaceholder')"
              v-model="password"
              v-bind="passwordAttrs"
              autocomplete="new-password"
              :disabled="isSubmitting"
              :class="{ 'border-destructive focus-visible:ring-destructive': errors.password }"
            />
            <p v-if="errors.password" class="text-xs text-destructive">
              {{ errors.password }}
            </p>
          </div>

          <!-- Xác nhận mật khẩu -->
          <div class="space-y-2">
            <Label for="confirmPassword">{{ t('auth.confirmPassword') }}</Label>
            <Input
              id="confirmPassword"
              type="password"
              :placeholder="t('auth.confirmPasswordPlaceholder')"
              v-model="confirmPassword"
              v-bind="confirmPasswordAttrs"
              autocomplete="new-password"
              :disabled="isSubmitting"
              :class="{ 'border-destructive focus-visible:ring-destructive': errors.confirmPassword }"
            />
            <p v-if="errors.confirmPassword" class="text-xs text-destructive">
              {{ errors.confirmPassword }}
            </p>
          </div>

          <!-- Múi giờ (Combobox) -->
          <div class="space-y-2">
            <Label>{{ t('auth.timezone') }}</Label>
            <TimezoneCombobox
              v-model="timezone"
              :disabled="isSubmitting"
              :error="Boolean(errors.timezone)"
            />
            <p v-if="errors.timezone" class="text-xs text-destructive">
              {{ errors.timezone }}
            </p>
            <p class="text-[11px] text-muted-foreground/70">
              {{ t('auth.timezoneHelp') }}
            </p>
          </div>

          <!-- Mã cài đặt (nếu server bật INSTALL_TOKEN) -->
          <div v-if="authStore.requiresInstallToken" class="space-y-2">
            <Label for="setupToken">{{ t('auth.installToken') }}</Label>
            <Input
              id="setupToken"
              type="password"
              :placeholder="t('auth.installTokenPlaceholder')"
              v-model="setupToken"
              v-bind="setupTokenAttrs"
              autocomplete="off"
              :disabled="isSubmitting"
            />
          </div>

          <!-- Nút Submit -->
          <Button type="submit" class="w-full mt-4" :disabled="isSubmitting">
            <Loader2 v-if="isSubmitting" class="mr-2 h-4 w-4 animate-spin" />
            <span v-if="isSubmitting">{{ t('auth.setupSubmitting') }}</span>
            <span v-else>{{ t('auth.setupSubmit') }}</span>
          </Button>
        </form>
      </CardContent>
    </Card>
  </main>
</template>
