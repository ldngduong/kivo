<script setup lang="ts">
import { Bell } from 'lucide-vue-next'
</script>

<template>
  <div class="h-full flex flex-col space-y-4">
    <div class="flex-1 rounded-lg border border-dashed border-border/60 bg-muted/5 flex flex-col items-center justify-center p-8 text-center select-none">
      <div class="p-3 rounded-lg bg-primary/10 text-primary mb-3">
        <Bell class="h-6 w-6" />
      </div>
      <p class="text-xs text-muted-foreground max-w-sm">
        Tính năng nhắc nhở công việc đang được cập nhật.
      </p>
    </div>
  </div>
</template>
