/**
 * Business details that Indian e-commerce rules ask you to publish.
 * Fill these in before taking real orders. Anything left blank shows as "not published yet".
 */
export const business = {
  legalName: '',
  address: '',
  gstin: '',
  careEmail: '',
  carePhone: '',
  careHours: '',
  grievanceOfficer: '',
  grievanceEmail: '',
  grievancePhone: '',
}

export type PolicyId = 'contact' | 'shipping' | 'returns' | 'privacy' | 'terms'
/** Paste each approved policy as paragraphs. An empty list shows as "not published yet". */
export const policies: Record<PolicyId, { title: string; paragraphs: string[] }> = {
  contact: { title: 'Contact and grievances', paragraphs: [] },
  shipping: { title: 'Shipping', paragraphs: [] },
  returns: { title: 'Cancellations and returns', paragraphs: [] },
  privacy: { title: 'Privacy', paragraphs: [] },
  terms: { title: 'Terms of sale', paragraphs: [] },
}

export const states = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal']

export const money = (n: number) => '₹' + n.toLocaleString('en-IN')
/** Returns the 10-digit number, or '' when it is not an Indian mobile number. */
export const indianMobile = (value: string) => value.replace(/[\s()-]/g, '').match(/^(?:\+?91|0)?([6-9]\d{9})$/)?.[1] ?? ''
export const isPincode = (value: string) => /^[1-9]\d{5}$/.test(value)
export const errorText = (e: unknown, fallback: string) => e instanceof Error ? e.message : fallback

export function readLocal<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback } catch { return fallback }
}
export function saveLocal(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage full or blocked: keep working in memory */ }
}
