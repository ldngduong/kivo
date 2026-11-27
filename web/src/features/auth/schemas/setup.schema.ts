import { z } from 'zod'

export const setupSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập tên hiển thị')
      .max(80, 'Tên hiển thị tối đa 80 ký tự'),
    email: z
      .string()
      .trim()
      .min(1, 'Email không được để trống')
      .email('Địa chỉ email không đúng định dạng'),
    password: z
      .string()
      .min(12, 'Mật khẩu phải có ít nhất 12 ký tự theo chuẩn bảo mật')
      .max(128, 'Mật khẩu tối đa 128 ký tự'),
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận lại mật khẩu'),
    timezone: z.string().min(1, 'Múi giờ không được để trống'),
    setupToken: z.string().trim().optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Mật khẩu xác nhận không khớp',
    path: ['confirmPassword'],
  })

export type SetupFormValues = z.infer<typeof setupSchema>
