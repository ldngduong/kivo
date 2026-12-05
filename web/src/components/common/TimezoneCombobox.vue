<script setup lang="ts">
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, ChevronsUpDown } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { ScrollArea } from '@/components/ui/scroll-area'
import { getAllTimezones } from '@/lib/date/timezones'

const props = defineProps<{
  modelValue?: string
  disabled?: boolean
  error?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const { t } = useI18n()
const open = ref(false)
const timezones = getAllTimezones()

const currentLabel = computed(() => {
  if (!props.modelValue) return t('timezone.placeholder')
  const match = timezones.find((t) => t.value === props.modelValue)
  return match ? match.label : props.modelValue
})

function handleSelect(tzValue: string) {
  emit('update:modelValue', tzValue)
  open.value = false
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <Button
        type="button"
        variant="outline"
        role="combobox"
        :aria-expanded="open"
        :disabled="disabled"
        class="w-full justify-between font-normal text-left h-9 px-3"
        :class="[
          !modelValue && 'text-muted-foreground',
          error && 'border-destructive focus-visible:ring-destructive'
        ]"
      >
        <span class="truncate">{{ currentLabel }}</span>
        <ChevronsUpDown class="ml-2 h-4 w-4 shrink-0 opacity-50" />
      </Button>
    </PopoverTrigger>

    <PopoverContent class="w-(--reka-popper-anchor-width) min-w-[260px] max-w-[calc(100vw-2rem)] p-0" align="start">
      <Command>
        <CommandInput :placeholder="t('timezone.searchPlaceholder')" />
        <CommandEmpty>{{ t('timezone.empty') }}</CommandEmpty>
        <CommandList class="max-h-none overflow-hidden">
          <!-- Dùng ScrollArea tùy biến thanh cuộn mỏng, tinh tế của shadcn thay vì thanh cuộn thô của trình duyệt -->
          <ScrollArea class="h-64">
            <CommandGroup>
              <CommandItem
                v-for="tz in timezones"
                :key="tz.value"
                :value="tz.searchKey"
                class="cursor-pointer text-xs py-2"
                @select="() => handleSelect(tz.value)"
              >
                <Check
                  class="mr-2 h-4 w-4 flex-shrink-0"
                  :class="modelValue === tz.value ? 'opacity-100 text-primary' : 'opacity-0'"
                />
                <span class="truncate">{{ tz.label }}</span>
              </CommandItem>
            </CommandGroup>
          </ScrollArea>
        </CommandList>
      </Command>
    </PopoverContent>
  </Popover>
</template>
