import { z } from 'zod'

type TranslateFn = (key: string) => string

export function createLoginSchema(t: TranslateFn) {
  return z.object({
    email: z
      .string()
      .trim()
      .min(1, t('validation.emailRequired'))
      .email(t('validation.emailInvalid')),
    password: z.string().min(1, t('validation.passwordRequired')),
  })
}

export const loginSchema = createLoginSchema((key) => key)

export type LoginFormValues = z.infer<typeof loginSchema>
