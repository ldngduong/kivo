<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2, LogOut, MonitorSmartphone, Trash2 } from 'lucide-vue-next'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { http } from '@/lib/api/http-client'
import { getApiErrorMessage } from '@/lib/api/api-error'

interface ActiveSessionDto {
  id: string
  createdAt: string
  lastActiveAt: string
  ip: string | null
  userAgent: string | null
  isCurrent: boolean
}

const emit = defineEmits<{
  success: [msg: string]
  error: [msg: string]
}>()

const { t, locale } = useI18n()
const { confirm } = useConfirmDialog()
const sessions = ref<ActiveSessionDto[]>([])
const isLoading = ref(false)
const isRevokingAll = ref(false)
const revokingId = ref<string | null>(null)

async function loadSessions() {
  isLoading.value = true
  try {
    const { data } = await http.get<ActiveSessionDto[]>('/auth/sessions')
    sessions.value = data
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.error')))
  } finally {
    isLoading.value = false
  }
}

async function handleRevoke(id: string) {
  if (revokingId.value) return
  const confirmed = await confirm({
    title: t('settings.sessions.title'),
    description: t('settings.sessions.revokeOneConfirm'),
    confirmLabel: t('common.delete'),
    variant: 'destructive',
  })
  if (!confirmed) return
  revokingId.value = id
  try {
    await http.delete(`/auth/sessions/${id}`)
    sessions.value = sessions.value.filter((s) => s.id !== id)
    emit('success', t('settings.sessions.revokedOne'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.error')))
  } finally {
    revokingId.value = null
  }
}

async function handleRevokeOthers() {
  if (isRevokingAll.value) return
  const confirmed = await confirm({
    title: t('settings.sessions.revokeOthersButton'),
    description: t('settings.sessions.revokeOthersConfirm'),
    confirmLabel: t('settings.sessions.revokeOthersButton'),
    variant: 'destructive',
  })
  if (!confirmed) return
  isRevokingAll.value = true
  try {
    await http.post('/auth/sessions/revoke-others')
    await loadSessions()
    emit('success', t('settings.sessions.revokedOthersSuccess'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.error')))
  } finally {
    isRevokingAll.value = false
  }
}

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString(locale.value === 'vi' ? 'vi-VN' : 'en-US')
}

onMounted(() => {
  void loadSessions()
})
</script>

<template>
  <Card class="border-border/50">
    <CardHeader class="pb-3">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2">
          <MonitorSmartphone class="h-4 w-4 text-primary" />
          <CardTitle class="text-sm font-semibold">{{ t('settings.sessions.title') }}</CardTitle>
        </div>
        <Button
          v-if="sessions.filter((s) => !s.isCurrent).length > 0"
          type="button"
          variant="outline"
          size="sm"
          class="h-7.5 text-xs gap-1.5 text-destructive hover:text-destructive"
          :disabled="isRevokingAll"
          @click="handleRevokeOthers"
        >
          <Loader2 v-if="isRevokingAll" class="h-3.5 w-3.5 animate-spin" />
          <LogOut v-else class="h-3.5 w-3.5" />
          <span>{{ t('settings.sessions.revokeOthersButton') }}</span>
        </Button>
      </div>
      <CardDescription class="text-xs">
        {{ t('settings.sessions.desc') }}
      </CardDescription>
    </CardHeader>
    <CardContent>
      <div v-if="isLoading" class="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 class="h-3.5 w-3.5 animate-spin" />
        <span>{{ t('common.loading') }}</span>
      </div>
      <div v-else-if="sessions.length === 0" class="text-xs text-muted-foreground">
        {{ t('settings.sessions.empty') }}
      </div>
      <div v-else class="divide-y divide-border/40 rounded-lg border border-border/50">
        <div v-for="s in sessions" :key="s.id" class="flex items-center justify-between gap-2 px-3 py-2 text-xs">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="font-medium text-foreground truncate">
                {{ s.userAgent || t('settings.sessions.unknownDevice') }}
              </span>
              <span
                v-if="s.isCurrent"
                class="text-[10px] font-semibold px-1.5 py-0.25 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0"
              >
                {{ t('settings.sessions.current') }}
              </span>
            </div>
            <p class="text-[11px] text-muted-foreground mt-0.5">
              IP: {{ s.ip || '--' }} • {{ t('settings.sessions.lastActive') }}: {{ formatDateTime(s.lastActiveAt) }}
            </p>
          </div>
          <Button
            v-if="!s.isCurrent"
            type="button"
            variant="ghost"
            size="icon"
            :aria-label="t('common.delete')"
            :disabled="revokingId === s.id || isRevokingAll"
            class="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
            @click="handleRevoke(s.id)"
          >
            <Loader2 v-if="revokingId === s.id" class="h-3.5 w-3.5 animate-spin" />
            <Trash2 v-else class="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </CardContent>
  </Card>
</template>
