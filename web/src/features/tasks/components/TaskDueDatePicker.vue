<script setup lang="ts">
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Calendar as CalendarIcon, Clock, X } from 'lucide-vue-next'
import { CalendarDate, today, getLocalTimeZone } from '@internationalized/date'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Calendar } from '@/components/ui/calendar'
import { Button } from '@/components/ui/button'

const props = defineProps<{
  date: CalendarDate | undefined
  time: string
}>()

const emit = defineEmits<{
  'update:date': [value: CalendarDate | undefined]
  'update:time': [value: string]
}>()

const { t, locale } = useI18n()
const isOpen = ref(false)

const formattedDueDateButton = computed(() => {
  if (!props.date) return t('tasks.form.duePlaceholder')
  const d = new Date(props.date.year, props.date.month - 1, props.date.day)
  const isVi = locale.value === 'vi'
  const dateStr = d.toLocaleDateString(isVi ? 'vi-VN' : 'en-US', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
  })
  if (props.time) {
    return t('tasks.form.atTime', { date: dateStr, time: props.time })
  }
  return `${dateStr} (${t('tasks.form.allDay')})`
})

function selectToday() {
  emit('update:date', today(getLocalTimeZone()))
}

function selectTomorrow() {
  emit('update:date', today(getLocalTimeZone()).add({ days: 1 }))
}

function clearDate() {
  emit('update:date', undefined)
  emit('update:time', '')
}
</script>

<template>
  <Popover v-model:open="isOpen">
    <PopoverTrigger as-child>
      <Button
        type="button"
        variant="outline"
        class="w-full justify-between text-left font-normal h-9 rounded-lg px-3 group/due hover:border-border/80"
        :class="{ 'text-muted-foreground': !date }"
      >
        <div class="flex items-center gap-2 truncate">
          <CalendarIcon class="h-4 w-4 text-muted-foreground shrink-0" />
          <span class="truncate">{{ formattedDueDateButton }}</span>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <span
            v-if="time"
            class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium bg-primary/10 text-primary"
          >
            <Clock class="h-3 w-3" />
            {{ time }}
          </span>
          <button
            v-if="date"
            type="button"
            class="p-0.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
            :title="t('common.clearDate')"
            @click.stop="clearDate"
          >
            <X class="h-3.5 w-3.5" />
          </button>
        </div>
      </Button>
    </PopoverTrigger>

    <PopoverContent class="w-auto p-0 rounded-lg border-border/60 shadow-xl overflow-hidden" align="start">
      <Calendar
        :model-value="date"
        :time="time"
        with-time
        initial-focus
        @update:model-value="(val: unknown) => emit('update:date', val as CalendarDate | undefined)"
        @update:time="(val: string) => emit('update:time', val)"
      />
      <div class="p-2.5 border-t border-border/40 flex items-center justify-between gap-2 bg-muted/20">
        <div class="flex items-center gap-1.5">
          <Button type="button" variant="ghost" size="sm" class="text-xs h-7 px-2.5 rounded-md" @click="selectToday">
            {{ t('common.today') }}
          </Button>
          <Button type="button" variant="ghost" size="sm" class="text-xs h-7 px-2.5 rounded-md" @click="selectTomorrow">
            {{ t('common.tomorrow') }}
          </Button>
        </div>
        <div class="flex items-center gap-1.5">
          <Button
            v-if="date"
            type="button"
            variant="ghost"
            size="sm"
            class="text-xs text-destructive hover:text-destructive h-7 px-2.5 rounded-md"
            @click="clearDate"
          >
            {{ t('common.clearDate') }}
          </Button>
          <Button type="button" size="sm" class="text-xs h-7 px-3 rounded-md font-medium" @click="isOpen = false">
            {{ t('common.done') }}
          </Button>
        </div>
      </div>
    </PopoverContent>
  </Popover>
</template>
