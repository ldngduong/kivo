import { describe, expect, it } from 'vitest'
import { alertMessage, confirmAction, useConfirmDialogState } from './useConfirmDialog'

describe('useConfirmDialog', () => {
  it('resolves true when confirmed and closes dialog', async () => {
    const { state, onConfirm } = useConfirmDialogState()
    const promise = confirmAction({
      title: 'Delete task',
      description: 'Are you sure?',
      variant: 'destructive',
    })

    expect(state.open).toBe(true)
    expect(state.mode).toBe('confirm')
    onConfirm()

    await expect(promise).resolves.toBe(true)
    expect(state.open).toBe(false)
  })

  it('resolves false when cancelled or dismissed via openChange', async () => {
    const { state, onCancel, onOpenChange } = useConfirmDialogState()

    const cancelPromise = confirmAction({ description: 'Cancel me' })
    onCancel()
    await expect(cancelPromise).resolves.toBe(false)

    const dismissPromise = confirmAction({ description: 'Dismiss me' })
    onOpenChange(false)
    await expect(dismissPromise).resolves.toBe(false)
    expect(state.open).toBe(false)
  })

  it('resolves alertMessage when acknowledged', async () => {
    const { state, onConfirm } = useConfirmDialogState()
    const promise = alertMessage({ description: 'Done' })

    expect(state.open).toBe(true)
    expect(state.mode).toBe('alert')
    onConfirm()

    await expect(promise).resolves.toBeUndefined()
    expect(state.open).toBe(false)
  })
})
