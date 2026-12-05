import { z } from 'zod'

type TranslateFn = (key: string) => string

export function createTaskSchema(t: TranslateFn) {
  return z.object({
    title: z
      .string()
      .trim()
      .min(1, t('validation.taskTitleRequired'))
      .max(160, t('validation.taskTitleMax')),
    description: z.string().max(5000, t('validation.taskDescriptionMax')).optional(),
    imageUrl: z.string().optional().nullable(),
    columnId: z.string().min(1, t('validation.taskColumnRequired')),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const).default('MEDIUM'),
    dueAt: z.string().optional(),
  })
}

export const taskSchema = createTaskSchema((key) => key)

export type TaskFormValues = z.infer<typeof taskSchema>
