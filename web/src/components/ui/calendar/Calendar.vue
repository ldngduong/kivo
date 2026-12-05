<script setup lang="ts">
import type { CalendarRootEmits, CalendarRootProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { reactiveOmit } from '@vueuse/core'
import { getLocalTimeZone, today } from '@internationalized/date'
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Clock } from 'lucide-vue-next'
import { cn } from 'cn'
import {
  CalendarCell,
  CalendarCellTrigger,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHead,
  CalendarGridRow,
  CalendarHeadCell,
  CalendarHeader,
  CalendarHeading,
  CalendarNext,
  CalendarPrev,
  CalendarRoot,
  useForwardPropsEmits,
} from 'reka-ui'
import { buttonVariants } from '@/components/ui/button'

const props = withDefaults(
  defineProps<
    CalendarRootProps & {
      class?: HTMLAttributes['class']
      withTime?: boolean
      time?: string
      minuteStep?: number
    }
  >(),
  {
    modelValue: undefined,
    placeholder: undefined,
    withTime: false,
    time: '',
    minuteStep: 5,
  },
)

const emits = defineEmits<
  CalendarRootEmits & {
    'update:time': [value: string]
  }
>()

const delegatedProps = reactiveOmit(props, 'class', 'withTime', 'time', 'minuteStep')
const forwarded = useForwardPropsEmits(delegatedProps, emits)

const { t, locale } = useI18n()
const calendarLocale = computed(() => (locale.value === 'vi' ? 'vi-VN' : 'en-US'))

// Trên mobile (< sm), tách tab Ngày / Giờ để gọn chiều cao và không bị tràn màn hình
const mobileTab = ref<'date' | 'time'>('date')

// Danh sách giờ: 00 - 23
const hoursList = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))

const selectedHour = ref('')
const selectedMinute = ref('')

// Danh sách phút: 00, 05, 10, ... 55 (hoặc phút hiện tại nếu lẻ)
const minutesList = computed(() => {
  const step = props.minuteStep || 5
  const base = Array.from({ length: Math.ceil(60 / step) }, (_, i) =>
    String(i * step).padStart(2, '0'),
  )
  if (selectedMinute.value && !base.includes(selectedMinute.value)) {
    return [...base, selectedMinute.value].sort()
  }
  return base
})

watch(
  () => props.time,
  (val) => {
    if (!val) {
      selectedHour.value = ''
      selectedMinute.value = ''
      return
    }
    const [h, m] = val.split(':')
    selectedHour.value = h || ''
    selectedMinute.value = m || ''
  },
  { immediate: true },
)

function ensureDateSelected() {
  if (!props.modelValue) {
    emits('update:modelValue', today(getLocalTimeZone()))
  }
}

function updateTime(h: string, m: string) {
  selectedHour.value = h
  selectedMinute.value = m
  if (h && m) {
    ensureDateSelected()
    emits('update:time', `${h}:${m}`)
  } else if (!h && !m) {
    emits('update:time', '')
  }
}

function onHourClick(h: string) {
  const m = selectedMinute.value || '00'
  updateTime(h, m)
}

function onMinuteClick(m: string) {
  const h = selectedHour.value || '09'
  updateTime(h, m)
}

function setTimePreset(preset: string) {
  const [h, m] = preset.split(':')
  if (h && m) {
    updateTime(h, m)
  }
}

function clearTime() {
  updateTime('', '')
}
</script>

<template>
  <div :class="cn('flex flex-col sm:flex-row select-none', props.class)">
    <!-- Thanh chuyển tab Ngày / Giờ chỉ hiển thị trên mobile khi bật withTime -->
    <div
      v-if="withTime"
      class="flex sm:hidden items-center gap-1 p-2 border-b border-border/40 bg-muted/20"
    >
      <button
        type="button"
        :class="
          cn(
            'flex-1 h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer touch-manipulation',
            mobileTab === 'date'
              ? 'bg-background text-foreground shadow-xs border border-border/60'
              : 'text-muted-foreground hover:text-foreground',
          )
        "
        @click="mobileTab = 'date'"
      >
        <CalendarIcon class="size-3.5" />
        <span>{{ t('calendar.dateTab') }}</span>
      </button>
      <button
        type="button"
        :class="
          cn(
            'flex-1 h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer touch-manipulation',
            mobileTab === 'time'
              ? 'bg-background text-foreground shadow-xs border border-border/60'
              : 'text-muted-foreground hover:text-foreground',
          )
        "
        @click="mobileTab = 'time'"
      >
        <Clock class="size-3.5" />
        <span>{{ t('calendar.timeTab') }}</span>
        <span
          v-if="props.time"
          class="px-1.5 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-semibold leading-none"
        >
          {{ props.time }}
        </span>
      </button>
    </div>

    <!-- Phần 1: Lịch ngày tháng chuẩn Shadcn / Reka-UI -->
    <CalendarRoot
      v-slot="{ grid, weekDays }"
      v-bind="forwarded"
      :locale="props.locale ?? calendarLocale"
      :class="cn('p-3', withTime && mobileTab === 'time' ? 'hidden sm:block' : 'block')"
    >
      <CalendarHeader class="flex items-center justify-between pt-1 relative">
        <CalendarPrev
          :class="
            cn(
              buttonVariants({ variant: 'outline' }),
              'size-8 sm:size-7 bg-transparent p-0 opacity-75 hover:opacity-100 cursor-pointer rounded-lg touch-manipulation',
            )
          "
        >
          <slot name="prev-icon">
            <ChevronLeft class="size-4" />
          </slot>
        </CalendarPrev>

        <CalendarHeading class="text-sm font-semibold capitalize" />

        <CalendarNext
          :class="
            cn(
              buttonVariants({ variant: 'outline' }),
              'size-8 sm:size-7 bg-transparent p-0 opacity-75 hover:opacity-100 cursor-pointer rounded-lg touch-manipulation',
            )
          "
        >
          <slot name="next-icon">
            <ChevronRight class="size-4" />
          </slot>
        </CalendarNext>
      </CalendarHeader>

      <div class="flex flex-col gap-y-4 mt-3 sm:flex-row sm:gap-x-4 sm:gap-y-0">
        <CalendarGrid
          v-for="month in grid"
          :key="month.value.toString()"
          class="w-full border-collapse space-y-1"
        >
          <CalendarGridHead>
            <CalendarGridRow class="grid grid-cols-7 w-full">
              <CalendarHeadCell
                v-for="day in weekDays"
                :key="day"
                class="text-muted-foreground rounded-md h-8 w-full sm:w-8 flex items-center justify-center font-normal text-[0.8rem]"
              >
                {{ day }}
              </CalendarHeadCell>
            </CalendarGridRow>
          </CalendarGridHead>
          <CalendarGridBody class="grid">
            <CalendarGridRow
              v-for="(weekDates, index) in month.rows"
              :key="`weekDate-${index}`"
              class="grid grid-cols-7 mt-1.5 w-full"
            >
              <CalendarCell
                v-for="weekDate in weekDates"
                :key="weekDate.toString()"
                :date="weekDate"
                class="relative flex items-center justify-center text-center text-sm p-0 focus-within:relative focus-within:z-20"
              >
                <CalendarCellTrigger
                  :day="weekDate"
                  :month="month.value"
                  :class="
                    cn(
                      buttonVariants({ variant: 'ghost' }),
                      'size-9 sm:size-8 p-0 font-normal cursor-pointer rounded-lg text-xs touch-manipulation aria-selected:opacity-100',
                      'data-[today]:bg-accent data-[today]:text-accent-foreground data-[today]:font-semibold',
                      'data-[selected]:bg-primary data-[selected]:text-primary-foreground data-[selected]:hover:bg-primary data-[selected]:hover:text-primary-foreground data-[selected]:font-semibold',
                      'data-[outside-view]:text-muted-foreground/40 data-[outside-view]:opacity-50',
                      'data-[disabled]:text-muted-foreground/30 data-[disabled]:opacity-40 data-[disabled]:cursor-not-allowed',
                    )
                  "
                />
              </CalendarCell>
            </CalendarGridRow>
          </CalendarGridBody>
        </CalendarGrid>
      </div>
    </CalendarRoot>

    <!-- Phần 2: Bảng chọn Giờ (Hiển thị khi withTime = true) -->
    <div
      v-if="withTime"
      :class="
        cn(
          'p-3 w-full sm:w-52 flex-col justify-between sm:border-l border-border/40 bg-muted/5 select-none',
          mobileTab === 'time' ? 'flex' : 'hidden sm:flex',
        )
      "
    >
      <div>
        <!-- Tiêu đề: Giờ đang chọn -->
        <div class="flex items-center justify-between pb-2 mb-2.5 border-b border-border/40">
          <div class="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Clock class="h-3.5 w-3.5 text-muted-foreground" />
            <span>{{ t('calendar.hour') }}</span>
            <span
              v-if="props.time"
              class="text-primary font-bold bg-primary/10 px-1.5 py-0.5 rounded text-xs"
            >
              {{ props.time }}
            </span>
            <span v-else class="text-muted-foreground font-normal italic text-xs">
              {{ t('calendar.allDay') }}
            </span>
          </div>
          <button
            v-if="props.time"
            type="button"
            class="text-[11px] text-muted-foreground hover:text-destructive transition-colors cursor-pointer touch-manipulation"
            :title="t('calendar.clearTooltip')"
            @click="clearTime"
          >
            {{ t('calendar.clear') }}
          </button>
        </div>

        <!-- Các mốc giờ nhanh phổ biến -->
        <div class="mb-2.5">
          <div class="text-[10px] font-semibold text-muted-foreground mb-1 uppercase tracking-tight">
            {{ t('calendar.popular') }}
          </div>
          <div class="grid grid-cols-3 gap-1.5 sm:gap-1">
            <button
              v-for="preset in ['09:00', '12:00', '14:00', '17:00', '19:00', '21:00']"
              :key="preset"
              type="button"
              :class="
                cn(
                  'py-1.5 sm:py-1 px-1 rounded-md text-xs sm:text-[11px] font-medium transition-colors cursor-pointer border text-center touch-manipulation',
                  props.time === preset
                    ? 'bg-primary text-primary-foreground border-primary font-semibold shadow-2xs'
                    : 'bg-background hover:bg-muted text-muted-foreground hover:text-foreground border-border/60',
                )
              "
              @click="setTimePreset(preset)"
            >
              {{ preset }}
            </button>
          </div>
        </div>

        <!-- 2 cột cuộn Giờ & Phút hỗ trợ cuộn cảm ứng mượt trên mobile -->
        <div>
          <div class="text-[10px] font-semibold text-muted-foreground mb-1 uppercase tracking-tight">
            {{ t('calendar.custom') }}
          </div>
          <div
            class="flex items-start gap-1.5 justify-center bg-background p-1.5 rounded-lg border border-border/50"
          >
            <!-- Cột Giờ -->
            <div class="flex flex-col items-center flex-1">
              <span class="text-[10px] text-muted-foreground mb-1 font-medium">
                {{ t('calendar.hours') }}
              </span>
              <div
                class="h-36 sm:h-32 w-full rounded border border-border/30 bg-muted/10 p-0.5 overflow-y-auto overscroll-contain touch-pan-y"
              >
                <div class="flex flex-col gap-0.5">
                  <button
                    v-for="h in hoursList"
                    :key="h"
                    type="button"
                    :class="
                      cn(
                        'h-8 sm:h-6 w-full rounded text-xs font-medium transition-colors cursor-pointer flex items-center justify-center touch-manipulation',
                        selectedHour === h
                          ? 'bg-primary text-primary-foreground font-semibold shadow-2xs'
                          : 'hover:bg-muted text-foreground',
                      )
                    "
                    @click="onHourClick(h)"
                  >
                    {{ h }}
                  </button>
                </div>
              </div>
            </div>

            <span class="text-xs font-bold text-muted-foreground/40 pt-5">:</span>

            <!-- Cột Phút -->
            <div class="flex flex-col items-center flex-1">
              <span class="text-[10px] text-muted-foreground mb-1 font-medium">
                {{ t('calendar.minutes') }}
              </span>
              <div
                class="h-36 sm:h-32 w-full rounded border border-border/30 bg-muted/10 p-0.5 overflow-y-auto overscroll-contain touch-pan-y"
              >
                <div class="flex flex-col gap-0.5">
                  <button
                    v-for="m in minutesList"
                    :key="m"
                    type="button"
                    :class="
                      cn(
                        'h-8 sm:h-6 w-full rounded text-xs font-medium transition-colors cursor-pointer flex items-center justify-center touch-manipulation',
                        selectedMinute === m
                          ? 'bg-primary text-primary-foreground font-semibold shadow-2xs'
                          : 'hover:bg-muted text-foreground',
                      )
                    "
                    @click="onMinuteClick(m)"
                  >
                    {{ m }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
