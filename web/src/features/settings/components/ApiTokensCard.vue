<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, Copy, KeyRound, Loader2, Plus, Trash2 } from 'lucide-vue-next'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { copyToClipboard } from '@/lib/clipboard'
import { http } from '@/lib/api/http-client'
import { getApiErrorMessage } from '@/lib/api/api-error'

interface PatDto {
  id: string
  name: string
  tokenPrefix: string
  scopes: string[]
  defaultWorkspaceId: string | null
  lastUsedAt: string | null
  expiresAt: string | null
  createdAt: string
}

const emit = defineEmits<{
  success: [msg: string]
  error: [msg: string]
}>()

const { t, locale } = useI18n()
const { confirm } = useConfirmDialog()

const tokens = ref<PatDto[]>([])
const isLoading = ref(false)
const isCreating = ref(false)
const revokingId = ref<string | null>(null)
const name = ref('')
const scopes = ref<string[]>(['capture', 'read'])
const expiresInDays = ref<string>('')
const newlyCreatedToken = ref('')
const newlyCreatedTokenId = ref<string | null>(null)
const copiedToken = ref(false)
const copiedBookmarklet = ref(false)
let copyTokenTimer: ReturnType<typeof setTimeout> | null = null
let copyBookmarkletTimer: ReturnType<typeof setTimeout> | null = null

onUnmounted(() => {
  if (copyTokenTimer) clearTimeout(copyTokenTimer)
  if (copyBookmarkletTimer) clearTimeout(copyBookmarkletTimer)
})

const bookmarkletCode = computed(() => {
  const apiBase =
    import.meta.env.VITE_API_BASE_URL && /^https?:\/\//i.test(import.meta.env.VITE_API_BASE_URL)
      ? import.meta.env.VITE_API_BASE_URL.replace(/\/+$/, '')
      : `${typeof window !== 'undefined' ? window.location.origin : ''}/api/v1`
  const tokenPlaceholder = newlyCreatedToken.value || 'PASTE_YOUR_KIVO_TOKEN'
  const endpoint = apiBase.endsWith('/api/v1')
    ? `${apiBase}/capture/bookmark`
    : `${apiBase}/api/v1/capture/bookmark`
  return `javascript:(function(){fetch(${JSON.stringify(endpoint)},{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json','Authorization':'Bearer '+${JSON.stringify(tokenPlaceholder)}},body:JSON.stringify({url:location.href,title:document.title})}).then(function(r){alert(r.ok?'Saved to Kivo!':'Kivo capture failed: '+r.status)}).catch(function(e){alert('Kivo error: '+e)})})();`
})

function toggleScope(scope: string) {
  if (scopes.value.includes(scope)) {
    if (scopes.value.length > 1) {
      scopes.value = scopes.value.filter((s) => s !== scope)
    }
  } else {
    scopes.value = [...scopes.value, scope]
  }
}

async function fetchTokens() {
  isLoading.value = true
  try {
    const { data } = await http.get<PatDto[]>('/auth/tokens')
    tokens.value = data
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.error')))
  } finally {
    isLoading.value = false
  }
}

async function handleCreate() {
  if (!name.value.trim() || scopes.value.length === 0 || isCreating.value) return
  isCreating.value = true
  try {
    const days = Number(expiresInDays.value)
    const { data } = await http.post<PatDto & { token: string }>('/auth/tokens', {
      name: name.value.trim(),
      scopes: scopes.value,
      ...(Number.isFinite(days) && days > 0 ? { expiresInDays: Math.min(365, Math.floor(days)) } : {}),
    })
    newlyCreatedToken.value = data.token
    newlyCreatedTokenId.value = data.id
    name.value = ''
    expiresInDays.value = ''
    await fetchTokens()
    emit('success', t('settings.tokens.createdSuccess'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.error')))
  } finally {
    isCreating.value = false
  }
}

async function handleRevoke(id: string) {
  if (revokingId.value) return
  const confirmed = await confirm({
    title: t('settings.tokens.title'),
    description: t('settings.tokens.revokeConfirm'),
    confirmLabel: t('common.delete'),
    variant: 'destructive',
  })
  if (!confirmed) return
  revokingId.value = id
  try {
    await http.delete(`/auth/tokens/${id}`)
    tokens.value = tokens.value.filter((item) => item.id !== id)
    if (newlyCreatedTokenId.value === id) {
      newlyCreatedToken.value = ''
      newlyCreatedTokenId.value = null
    }
    emit('success', t('settings.tokens.revokedSuccess'))
  } catch (err) {
    emit('error', getApiErrorMessage(err, t('common.error')))
  } finally {
    revokingId.value = null
  }
}

async function copyText(text: string, which: 'token' | 'bookmarklet') {
  const ok = await copyToClipboard(text)
  if (!ok) {
    emit('error', t('common.copyFailed'))
    return
  }
  if (which === 'token') {
    copiedToken.value = true
    if (copyTokenTimer) clearTimeout(copyTokenTimer)
    copyTokenTimer = setTimeout(() => {
      copiedToken.value = false
    }, 2000)
  } else {
    copiedBookmarklet.value = true
    if (copyBookmarkletTimer) clearTimeout(copyBookmarkletTimer)
    copyBookmarkletTimer = setTimeout(() => {
      copiedBookmarklet.value = false
    }, 2000)
  }
}

function formatDate(iso: string | null) {
  if (!iso) return '--'
  return new Date(iso).toLocaleDateString(locale.value === 'vi' ? 'vi-VN' : 'en-US')
}

onMounted(() => {
  void fetchTokens()
})
</script>

<template>
  <Card class="border-border/50">
    <CardHeader class="pb-3">
      <div class="flex items-center gap-2">
        <KeyRound class="h-4 w-4 text-primary" />
        <CardTitle class="text-sm font-semibold">{{ t('settings.tokens.title') }}</CardTitle>
      </div>
      <CardDescription class="text-xs">
        {{ t('settings.tokens.desc') }}
      </CardDescription>
    </CardHeader>
    <CardContent class="space-y-4">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div class="sm:col-span-2 space-y-1">
          <Label for="pat-name-input" class="text-xs">{{ t('settings.tokens.nameLabel') }}</Label>
          <Input
            id="pat-name-input"
            v-model="name"
            :placeholder="t('settings.tokens.namePlaceholder')"
            class="h-8.5 text-xs"
          />
        </div>
        <div class="space-y-1">
          <Label for="pat-expiry-input" class="text-xs">{{ t('settings.tokens.expiryLabel') }}</Label>
          <Input
            id="pat-expiry-input"
            v-model="expiresInDays"
            type="number"
            min="1"
            max="365"
            placeholder="90"
            class="h-8.5 text-xs"
          />
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 flex-wrap">
          <button
            v-for="scope in ['capture', 'read', 'write']"
            :key="scope"
            type="button"
            class="px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer transition-colors"
            :class="
              scopes.includes(scope)
                ? 'border-primary bg-primary/10 text-primary font-semibold'
                : 'border-border/60 text-muted-foreground hover:text-foreground'
            "
            @click="toggleScope(scope)"
          >
            {{ scope }}
          </button>
        </div>

        <Button
          type="button"
          size="sm"
          class="h-8.5 text-xs gap-1.5"
          :disabled="!name.trim() || isCreating"
          @click="handleCreate"
        >
          <Loader2 v-if="isCreating" class="h-3.5 w-3.5 animate-spin" />
          <Plus v-else class="h-3.5 w-3.5" />
          <span>{{ t('settings.tokens.createButton') }}</span>
        </Button>
      </div>

      <div v-if="newlyCreatedToken" class="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
        <p class="text-[11px] font-medium text-amber-700 dark:text-amber-300">
          {{ t('settings.tokens.copyOnceNotice') }}
        </p>
        <div class="flex items-center gap-2">
          <Input :model-value="newlyCreatedToken" readonly class="h-8 text-xs font-mono bg-background" />
          <Button type="button" variant="outline" size="sm" class="h-8 text-xs gap-1 shrink-0" @click="copyText(newlyCreatedToken, 'token')">
            <Check v-if="copiedToken" class="h-3.5 w-3.5 text-emerald-500" />
            <Copy v-else class="h-3.5 w-3.5" />
            <span>{{ copiedToken ? t('bookmarks.copied') : t('common.copy') }}</span>
          </Button>
        </div>
      </div>

      <div v-if="isLoading" class="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 class="h-3.5 w-3.5 animate-spin" />
        <span>{{ t('common.loading') }}</span>
      </div>
      <div v-else-if="tokens.length > 0" class="divide-y divide-border/40 rounded-lg border border-border/50">
        <div v-for="tok in tokens" :key="tok.id" class="flex items-center justify-between gap-2 px-3 py-2 text-xs">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-semibold text-foreground">{{ tok.name }}</span>
              <code class="text-[10px] px-1.5 py-0.25 rounded bg-muted text-muted-foreground">{{ tok.tokenPrefix }}…</code>
              <span
                v-for="sc in tok.scopes"
                :key="sc"
                class="text-[10px] px-1.5 py-0.25 rounded bg-primary/10 text-primary font-medium"
              >
                {{ sc }}
              </span>
            </div>
            <p class="text-[11px] text-muted-foreground mt-0.5">
              {{ t('settings.tokens.lastUsed') }}: {{ formatDate(tok.lastUsedAt) }} • {{ t('settings.tokens.expires') }}: {{ formatDate(tok.expiresAt) }}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            :aria-label="t('common.delete')"
            :disabled="revokingId === tok.id"
            class="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
            @click="handleRevoke(tok.id)"
          >
            <Loader2 v-if="revokingId === tok.id" class="h-3.5 w-3.5 animate-spin" />
            <Trash2 v-else class="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div class="pt-2 border-t border-border/40 flex flex-wrap items-center justify-between gap-2">
        <div class="text-xs text-muted-foreground">
          <span class="font-semibold text-foreground">{{ t('settings.tokens.bookmarkletTitle') }}</span>
          — {{ t('settings.tokens.bookmarkletDesc') }}
        </div>
        <Button type="button" variant="outline" size="sm" class="h-7.5 text-xs gap-1.5" @click="copyText(bookmarkletCode, 'bookmarklet')">
          <Check v-if="copiedBookmarklet" class="h-3.5 w-3.5 text-emerald-500" />
          <Copy v-else class="h-3.5 w-3.5" />
          <span>{{ copiedBookmarklet ? t('bookmarks.copied') : t('settings.tokens.copyBookmarklet') }}</span>
        </Button>
      </div>
    </CardContent>
  </Card>
</template>
