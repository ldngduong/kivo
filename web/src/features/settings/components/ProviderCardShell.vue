<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Loader2, RotateCcw, Save } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'

defineProps<{
  title: string
  description: string
  configured?: boolean
  source?: 'user' | 'instance' | 'none'
  isSaving?: boolean
  isClearing?: boolean
  saveLabel: string
}>()

const emit = defineEmits<{
  save: []
  clear: []
}>()

const { t } = useI18n()
</script>

<template>
  <div class="rounded-xl bg-card border border-border/50 p-4 sm:p-5 shadow-2xs space-y-4">
    <!-- Header -->
    <div class="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-border/30">
      <div class="min-w-0 flex-1">
        <h3 class="text-xs sm:text-sm font-semibold text-foreground">
          {{ title }}
        </h3>
        <p class="text-xs text-muted-foreground mt-0.5">
          {{ description }}
        </p>
      </div>

      <span
        class="rounded-md px-2 py-0.5 text-[10px] font-medium shrink-0"
        :class="
          configured
            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400'
            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
        "
      >
        {{ configured ? t('settings.status.connected') : t('settings.status.notConfigured') }}
        <span v-if="configured" class="ml-1 opacity-70">
          ({{ source === 'user' ? t('settings.status.customUser') : t('settings.status.defaultEnv') }})
        </span>
      </span>
    </div>

    <!-- Form Body -->
    <div class="space-y-3">
      <slot />
    </div>

    <!-- Footer Actions -->
    <div class="pt-3 border-t border-border/30 flex flex-wrap items-center justify-between gap-2">
      <Button
        v-if="source === 'user'"
        type="button"
        variant="ghost"
        class="h-8 text-xs text-muted-foreground hover:text-foreground gap-1.5 rounded-lg"
        :disabled="isClearing"
        @click="emit('clear')"
      >
        <RotateCcw class="h-3.5 w-3.5" />
        <span>{{ isClearing ? t('settings.actions.restoring') : t('settings.actions.restoreDefault') }}</span>
      </Button>
      <div v-else />

      <Button
        type="button"
        class="h-8 text-xs font-semibold rounded-lg gap-1.5"
        :disabled="isSaving"
        @click="emit('save')"
      >
        <Loader2 v-if="isSaving" class="h-3.5 w-3.5 animate-spin" />
        <Save v-else class="h-3.5 w-3.5" />
        <span>{{ isSaving ? t('settings.actions.saving') : saveLabel }}</span>
      </Button>
    </div>
  </div>
</template>
