<script setup lang="ts">
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaQuery } from '@vueuse/core'
import { Calendar as CalendarIcon, Clock, X } from 'lucide-vue-next'
import { CalendarDate, today, getLocalTimeZone } from '@internationalized/date'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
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
const isMobile = useMediaQuery('(max-width: 639px)')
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
  <!-- Mobile (< 640px): dùng Dialog lồng nhau thay vì Popover để tránh FocusScope/portal chặn chạm & tràn màn hình -->
  <div v-if="isMobile" class="relative flex items-center w-full">
    <Button
      type="button"
      variant="outline"
      class="w-full justify-between text-left font-normal h-10 rounded-lg px-3 hover:border-border/80 touch-manipulation"
      :class="[
        { 'text-muted-foreground': !date },
        date ? 'pr-9' : '',
      ]"
      @click="isOpen = true"
    >
      <div class="flex items-center gap-2 truncate">
        <CalendarIcon class="h-4 w-4 text-muted-foreground shrink-0" />
        <span class="truncate">{{ formattedDueDateButton }}</span>
      </div>
      <span
        v-if="time"
        class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium bg-primary/10 text-primary shrink-0"
      >
        <Clock class="h-3 w-3" />
        {{ time }}
      </span>
    </Button>

    <button
      v-if="date"
      type="button"
      class="absolute right-2 p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer touch-manipulation"
      :title="t('common.clearDate')"
      :aria-label="t('common.clearDate')"
      @click="clearDate"
    >
      <X class="h-3.5 w-3.5" />
    </button>

    <Dialog v-model:open="isOpen">
      <DialogContent
        class="w-[calc(100vw-1.5rem)] max-w-[360px] max-h-[85dvh] p-0 gap-0 overflow-hidden flex flex-col rounded-xl border-border/60 shadow-xl"
        :show-close-button="false"
      >
        <DialogTitle class="sr-only">{{ t('calendar.pickDateAndTime') }}</DialogTitle>
        <DialogDescription class="sr-only">{{ t('tasks.form.dateHelp') }}</DialogDescription>

        <div class="overflow-y-auto overscroll-contain">
          <Calendar
            :model-value="date"
            :time="time"
            with-time
            @update:model-value="(val: unknown) => emit('update:date', val as CalendarDate | undefined)"
            @update:time="(val: string) => emit('update:time', val)"
          />
        </div>

        <div class="p-2.5 border-t border-border/40 flex flex-wrap items-center justify-between gap-2 bg-muted/20 shrink-0">
          <div class="flex items-center gap-1.5">
            <Button type="button" variant="ghost" size="sm" class="text-xs h-8 px-2.5 rounded-md touch-manipulation" @click="selectToday">
              {{ t('common.today') }}
            </Button>
            <Button type="button" variant="ghost" size="sm" class="text-xs h-8 px-2.5 rounded-md touch-manipulation" @click="selectTomorrow">
              {{ t('common.tomorrow') }}
            </Button>
          </div>
          <div class="flex items-center gap-1.5 ml-auto">
            <Button
              v-if="date"
              type="button"
              variant="ghost"
              size="sm"
              class="text-xs text-destructive hover:text-destructive h-8 px-2.5 rounded-md touch-manipulation"
              @click="clearDate"
            >
              {{ t('common.clearDate') }}
            </Button>
            <Button type="button" size="sm" class="text-xs h-8 px-3.5 rounded-md font-medium touch-manipulation" @click="isOpen = false">
              {{ t('common.done') }}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  </div>

  <!-- Desktop (>= 640px): Popover neo theo nút chọn, bỏ initial-focus để không xung đột FocusScope của Dialog cha -->
  <div v-else class="relative flex items-center w-full">
    <Popover v-model:open="isOpen">
      <PopoverTrigger as-child>
        <Button
          type="button"
          variant="outline"
          class="w-full justify-between text-left font-normal h-9 rounded-lg px-3 hover:border-border/80"
          :class="[
            { 'text-muted-foreground': !date },
            date ? 'pr-9' : '',
          ]"
        >
          <div class="flex items-center gap-2 truncate">
            <CalendarIcon class="h-4 w-4 text-muted-foreground shrink-0" />
            <span class="truncate">{{ formattedDueDateButton }}</span>
          </div>
          <span
            v-if="time"
            class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium bg-primary/10 text-primary shrink-0"
          >
            <Clock class="h-3 w-3" />
            {{ time }}
          </span>
        </Button>
      </PopoverTrigger>

      <PopoverContent
        class="w-auto p-0 rounded-lg border-border/60 shadow-xl"
        align="start"
        :collision-padding="8"
        :prioritize-position="true"
        @focus-outside.prevent
      >
        <Calendar
          :model-value="date"
          :time="time"
          with-time
          @update:model-value="(val: unknown) => emit('update:date', val as CalendarDate | undefined)"
          @update:time="(val: string) => emit('update:time', val)"
        />
        <div class="p-2.5 border-t border-border/40 flex flex-wrap items-center justify-between gap-2 bg-muted/20">
          <div class="flex items-center gap-1.5">
            <Button type="button" variant="ghost" size="sm" class="text-xs h-7 px-2.5 rounded-md" @click="selectToday">
              {{ t('common.today') }}
            </Button>
            <Button type="button" variant="ghost" size="sm" class="text-xs h-7 px-2.5 rounded-md" @click="selectTomorrow">
              {{ t('common.tomorrow') }}
            </Button>
          </div>
          <div class="flex items-center gap-1.5 ml-auto">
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

    <button
      v-if="date"
      type="button"
      class="absolute right-2 p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
      :title="t('common.clearDate')"
      :aria-label="t('common.clearDate')"
      @click="clearDate"
    >
      <X class="h-3.5 w-3.5" />
    </button>
  </div>
</template>
