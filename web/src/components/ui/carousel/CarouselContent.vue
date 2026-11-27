<script setup lang="ts">
import type { WithClassAsProps } from "./interface"
import { cn } from "cn"
import { useCarousel } from "./useCarousel"

defineOptions({
  inheritAttrs: false,
})

const props = defineProps<WithClassAsProps>()

const { setCarouselRef, orientation } = useCarousel()
</script>

<template>
  <div
    :ref="setCarouselRef"
    data-slot="carousel-content"
    class="overflow-hidden h-full flex-1 min-h-0"
  >
    <div
      :class="
        cn(
          'flex h-full items-stretch',
          orientation === 'horizontal' ? '-ml-4' : '-mt-4 flex-col',
          props.class,
        )"
      v-bind="$attrs"
    >
      <slot />
    </div>
  </div>
</template>
