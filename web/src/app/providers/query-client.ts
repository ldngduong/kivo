import { QueryClient } from '@tanstack/vue-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Dữ liệu được coi là tươi mới trong 60 giây, không refetch thừa
      staleTime: 60 * 1000,
      // Không tự động refetch lại khi người dùng đổi tab cửa sổ
      refetchOnWindowFocus: false,
      // Thử lại 1 lần nếu gặp lỗi mạng
      retry: 1,
    },
    mutations: {
      retry: 0,
    },
  },
})
