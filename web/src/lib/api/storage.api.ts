import { http } from './http-client'

/**
 * Tải file ảnh lên Cloudflare R2 qua API backend.
 * Trả về { url, key }
 */
export async function uploadImage(file: File): Promise<{ url: string; key: string }> {
  const formData = new FormData()
  formData.append('file', file)

  const { data } = await http.post<{ url: string; key: string }>('/storage/upload', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  })

  return data
}

/**
 * Xóa file ảnh khỏi Cloudflare R2 qua API backend.
 */
export async function deleteStorageFile(urlOrKey: string): Promise<void> {
  if (!urlOrKey) return
  try {
    await http.delete('/storage/file', {
      params: { url: urlOrKey },
    })
  } catch (err) {
    console.warn('Không thể xóa file trên Cloudflare R2:', err)
  }
}
