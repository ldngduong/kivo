import { z } from 'zod'

type TranslateFn = (key: string) => string

export function createSetupSchema(t: TranslateFn) {
  return z
    .object({
      displayName: z
        .string()
        .trim()
        .min(1, t('validation.displayNameRequired'))
        .max(80, t('validation.displayNameMax')),
      email: z
        .string()
        .trim()
        .min(1, t('validation.emailRequired'))
        .email(t('validation.emailInvalid')),
      password: z
        .string()
        .min(12, t('validation.passwordMin12'))
        .max(128, t('validation.passwordMax128')),
      confirmPassword: z.string().min(1, t('validation.confirmPasswordRequired')),
      timezone: z.string().min(1, t('validation.timezoneRequired')),
      setupToken: z.string().trim().optional(),
    })
    .refine((data) => data.password === data.confirmPassword, {
      message: t('validation.passwordMismatch'),
      path: ['confirmPassword'],
    })
}

export const setupSchema = createSetupSchema((key) => key)

export type SetupFormValues = z.infer<typeof setupSchema>
