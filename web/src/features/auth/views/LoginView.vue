<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { Loader2 } from 'lucide-vue-next'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'

import { useAuthStore } from '@/stores/auth.store'
import { loginApi } from '../api/auth.api'
import { createLoginSchema } from '../schemas/login.schema'
import { ApiError } from '@/lib/api/api-error'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const { t } = useI18n()

const serverError = ref<string | null>(null)
const validationSchema = computed(() => toTypedSchema(createLoginSchema(t)))

const { handleSubmit, defineField, errors, isSubmitting } = useForm({
  validationSchema,
  initialValues: {
    email: '',
    password: '',
  },
})

const [email, emailAttrs] = defineField('email')
const [password, passwordAttrs] = defineField('password')

function resolveSafeRedirect(raw: unknown): string {
  if (typeof raw !== 'string') return '/'
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/'
  return raw
}

const onSubmit = handleSubmit(async (values) => {
  serverError.value = null

  try {
    const user = await loginApi(values)
    authStore.setUser(user)

    const redirectPath = resolveSafeRedirect(route.query.redirect)
    await router.replace(redirectPath)
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code === 'INVALID_CREDENTIALS') {
        serverError.value = t('auth.invalidCredentials')
      } else {
        serverError.value = error.message || t('auth.loginFailed')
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

    <Card class="relative z-10 w-full max-w-md bg-card/90 backdrop-blur-md shadow-2xl">
      <CardHeader class="space-y-1.5 text-center">
        <CardTitle class="text-2xl font-bold tracking-tight">
          kivo.
        </CardTitle>
      </CardHeader>

      <CardContent>
        <!-- Thông báo lỗi từ server nếu đăng nhập thất bại -->
        <div
          v-if="serverError"
          role="alert"
          class="mb-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {{ serverError }}
        </div>

        <form @submit.prevent="onSubmit" class="space-y-4">
          <!-- Trường Email -->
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

          <!-- Trường Password -->
          <div class="space-y-2">
            <Label for="password">{{ t('auth.password') }}</Label>
            <Input
              id="password"
              type="password"
              placeholder="••••••••••••"
              v-model="password"
              v-bind="passwordAttrs"
              autocomplete="current-password"
              :disabled="isSubmitting"
              :class="{ 'border-destructive focus-visible:ring-destructive': errors.password }"
            />
            <p v-if="errors.password" class="text-xs text-destructive">
              {{ errors.password }}
            </p>
          </div>

          <!-- Nút Đăng nhập -->
          <Button type="submit" class="w-full mt-2" :disabled="isSubmitting">
            <Loader2 v-if="isSubmitting" class="mr-2 h-4 w-4 animate-spin" />
            <span v-if="isSubmitting">{{ t('auth.authenticating') }}</span>
            <span v-else>{{ t('auth.login') }}</span>
          </Button>
        </form>
      </CardContent>
    </Card>
  </main>
</template>
