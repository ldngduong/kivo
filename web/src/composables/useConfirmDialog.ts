import { reactive } from 'vue'

export interface ConfirmDialogOptions {
  title?: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'default' | 'destructive'
}

export interface AlertDialogMessageOptions {
  title?: string
  description: string
  confirmLabel?: string
}

interface ConfirmDialogState {
  open: boolean
  mode: 'confirm' | 'alert'
  title: string
  description: string
  confirmLabel: string
  cancelLabel: string
  variant: 'default' | 'destructive'
}

const state = reactive<ConfirmDialogState>({
  open: false,
  mode: 'confirm',
  title: '',
  description: '',
  confirmLabel: '',
  cancelLabel: '',
  variant: 'destructive',
})

let resolver: ((result: boolean) => void) | null = null

function settle(result: boolean) {
  state.open = false
  const resolve = resolver
  resolver = null
  resolve?.(result)
}

export function confirmAction(options: ConfirmDialogOptions): Promise<boolean> {
  if (resolver) {
    resolver(false)
    resolver = null
  }
  state.mode = 'confirm'
  state.title = options.title ?? ''
  state.description = options.description
  state.confirmLabel = options.confirmLabel ?? ''
  state.cancelLabel = options.cancelLabel ?? ''
  state.variant = options.variant ?? 'destructive'
  state.open = true

  return new Promise<boolean>((resolve) => {
    resolver = resolve
  })
}

export function alertMessage(options: AlertDialogMessageOptions): Promise<void> {
  if (resolver) {
    resolver(false)
    resolver = null
  }
  state.mode = 'alert'
  state.title = options.title ?? ''
  state.description = options.description
  state.confirmLabel = options.confirmLabel ?? ''
  state.cancelLabel = ''
  state.variant = 'default'
  state.open = true

  return new Promise<void>((resolve) => {
    resolver = () => resolve()
  })
}

export function useConfirmDialogState() {
  return {
    state,
    onConfirm: () => settle(true),
    onCancel: () => settle(false),
    onOpenChange: (nextOpen: boolean) => {
      if (!nextOpen && state.open) {
        settle(false)
      }
    },
  }
}

export function useConfirmDialog() {
  return {
    confirm: confirmAction,
    alert: alertMessage,
  }
}
