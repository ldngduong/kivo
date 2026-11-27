import { createI18n } from 'vue-i18n'
import vi from './locales/vi'
import en from './locales/en'

const savedLocale = typeof window !== 'undefined' ? localStorage.getItem('kivo-locale') || 'vi' : 'vi'

export const i18n = createI18n({
  legacy: false, // Bắt buộc false để dùng với Vue 3 Composition API
  locale: savedLocale,
  fallbackLocale: 'vi',
  messages: {
    vi,
    en,
  },
})

export default i18n
