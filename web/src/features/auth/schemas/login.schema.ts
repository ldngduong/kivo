import { z } from 'zod'

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Email không được để trống')
    .email('Địa chỉ email không đúng định dạng'),
  password: z
    .string()
    .min(1, 'Mật khẩu không được để trống'),
})

export type LoginFormValues = z.infer<typeof loginSchema>
