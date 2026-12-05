import { describe, expect, it } from 'vitest'
import { formatColumnName, resolveImageUrl } from './task.utils'

describe('task.utils', () => {
  const t = (key: string) => `i18n:${key}`

  it('normalizes default Kanban column names', () => {
    expect(formatColumnName('To do', t)).toBe('i18n:tasks.columns.todo')
    expect(formatColumnName('  doing ', t)).toBe('i18n:tasks.columns.inProgress')
    expect(formatColumnName('Done', t)).toBe('i18n:tasks.columns.done')
    expect(formatColumnName('Backlog', t)).toBe('Backlog')
  })

  it('handles empty and absolute image URLs', () => {
    expect(resolveImageUrl(null)).toBe('')
    expect(resolveImageUrl(undefined)).toBe('')
    expect(resolveImageUrl('https://cdn.example.com/a.png')).toBe('https://cdn.example.com/a.png')
  })
})
