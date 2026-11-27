import { z } from 'zod'

export const taskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Tiêu đề công việc không được để trống')
    .max(160, 'Tiêu đề tối đa 160 ký tự'),
  description: z.string().max(5000, 'Mô tả tối đa 5000 ký tự').optional(),
  imageUrl: z.string().optional().nullable(),
  columnId: z.string().min(1, 'Vui lòng chọn trạng thái cột'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const).default('MEDIUM'),
  dueAt: z.string().optional(),
})

export type TaskFormValues = z.infer<typeof taskSchema>
