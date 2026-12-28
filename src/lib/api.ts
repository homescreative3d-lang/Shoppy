const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? 'http://localhost:8000'

export type ApiUser = { id: string; email: string; full_name: string; role: 'customer' | 'admin' }
export type AuthResponse = { access_token: string; token_type: string; user: ApiUser }
export type ApiProduct = { id: string; name: string; description: string; category: string; price: string | number; old_price?: string | number | null; rating: string | number; tag?: string | null; image_url: string; stock: number; is_active: boolean }
export type ApiOrder = { id: string; order_number: string; customer_name: string; email: string; phone: string; shipping_address: Record<string, unknown>; status: string; subtotal: string | number; created_at: string; items: Array<{ product_id: string | null; product_name: string; unit_price: string | number; quantity: number; personalisation_text: string; template_name: string; source_photo_key: string; print_artwork_key: string; preview_key: string; design_metadata: Record<string, unknown> }> }

export class ApiError extends Error { constructor(message: string, public status: number) { super(message) } }
export async function api<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', 'Bearer ' + token)
  let response: Response
  try { response = await fetch(API_BASE + path, { ...options, headers }) }
  catch { throw new ApiError('Cannot reach Shoppy API. Check the API URL and deployment health.', 0) }
  if (!response.ok) {
    let message = 'Request failed (' + response.status + ')'
    try { const data = await response.json(); message = typeof data.detail === 'string' ? data.detail : data.detail?.[0]?.msg ?? message } catch { /* non-JSON error */ }
    throw new ApiError(message, response.status)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}
export const authLogin = (email: string, password: string) => api<AuthResponse>('/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })
export const authRegister = (full_name: string, email: string, password: string) => api<AuthResponse>('/api/v1/auth/register', { method: 'POST', body: JSON.stringify({ full_name, email, password }) })
export const authMe = (token: string) => api<ApiUser>('/api/v1/auth/me', {}, token)
export const uploadPrivateImage = async (file: File, token: string) => {
  const grant = await api<{ upload_url: string; object_key: string; headers: Record<string, string> }>('/api/v1/media/upload-url', { method: 'POST', body: JSON.stringify({ filename: file.name, content_type: file.type, size: file.size }) }, token)
  const response = await fetch(grant.upload_url, { method: 'PUT', headers: grant.headers, body: file })
  if (!response.ok) throw new ApiError('Image upload failed. Check private media storage configuration.', response.status)
  return grant.object_key
}
export const privateImageUrl = async (key: string, token: string) => (await api<{ download_url: string }>('/api/v1/media/download-url?key=' + encodeURIComponent(key), {}, token)).download_url
