const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? 'http://localhost:8000'

export type ApiUser = { id: string; email: string; full_name: string; role: 'customer' | 'admin' }
export type AuthResponse = { access_token: string; token_type: string; user: ApiUser }
export type ApiProduct = { id: string; name: string; description: string; category: string; price: string | number; old_price?: string | number | null; rating: string | number; tag?: string | null; image_url: string; stock: number; is_active: boolean; is_demo?: boolean; gallery?: Picture[]; details?: ProductDetails; model_shape?: 'none' | 'panel' | 'box' | 'cushion' | 'relief'; review_average?: number | null; review_count?: number }
export type Picture = { url: string; label: string; angle: number | null }
export type ProductDetails = { highlights: string[]; specs: { name: string; value: string }[]; tags: string[]; in_box: string; care: string; returns: string; making_days: number | null; delivery_days_min: number | null; delivery_days_max: number | null }
export type ApiReview = { id: string; product_id: string; author_name: string; rating: number; title: string; text: string; reply: string; created_at: string; hidden?: boolean; product_name?: string }
export type OrderStatus = 'new' | 'confirmed' | 'preparing' | 'shipped' | 'delivered' | 'cancelled'
export type SlotShape = 'rect' | 'rounded' | 'circle' | 'heart'
export type Slot = { x: number; y: number; width: number; height: number; shape: SlotShape }
export type ApiTemplate = { id: string; name: string; product_id: string | null; overlay_key: string; slot: Omit<Slot, 'shape'>; slots?: Slot[] | null; width_mm: number; height_mm: number; published: boolean }
export type ApiOrder = { id: string; order_number: string; customer_name: string; email: string; phone: string; shipping_address: Record<string, unknown>; status: OrderStatus; subtotal: string | number; payment_status: string; courier: string; tracking_number: string; created_at: string; items: Array<{ id: string; product_id: string | null; product_name: string; unit_price: string | number; quantity: number; personalisation_text: string; template_name: string; source_photo_key: string; print_artwork_key: string; preview_key: string; design_metadata: Record<string, unknown> }> }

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
    try { const data = await response.json(); message = typeof data.detail === 'string' ? data.detail : data.detail?.[0]?.msg?.replace(/^Value error, /, '') ?? message } catch { /* non-JSON error */ }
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
/** Sends a product picture to storage and returns the public address the shop uses for it. */
export const uploadProductImage = async (file: File, token: string) => {
  const grant = await api<{ upload_url: string; path: string; headers: Record<string, string> }>('/api/v1/admin/product-images', { method: 'POST', body: JSON.stringify({ filename: file.name, content_type: file.type, size: file.size }) }, token)
  const response = await fetch(grant.upload_url, { method: 'PUT', headers: grant.headers, body: file })
  if (!response.ok) throw new ApiError('The picture was not uploaded. Check photo storage in Settings.', response.status)
  return API_BASE + grant.path
}
export const privateImageUrl = async (key: string, token: string) => (await api<{ download_url: string }>('/api/v1/media/download-url?key=' + encodeURIComponent(key), {}, token)).download_url

export const templateSlots = (t: ApiTemplate): Slot[] => t.slots?.length ? t.slots : [{ ...t.slot, shape: 'rect' }]
const isBuiltIn = (key: string) => key.startsWith('demo/templates/')
/** Address of a design's frame artwork: shipped with the site, or signed from private storage. */
export async function artworkUrl(t: Pick<ApiTemplate, 'id' | 'overlay_key'>, adminToken?: string) {
  if (isBuiltIn(t.overlay_key)) return '/' + t.overlay_key
  if (adminToken) return privateImageUrl(t.overlay_key, adminToken)
  return (await api<{ download_url: string }>('/api/v1/design-templates/' + t.id + '/artwork-url')).download_url
}
