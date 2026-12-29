import { useEffect, useState, type FormEvent } from 'react'
import { CheckCircleIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { api, type ApiOrder, type ApiUser } from '../lib/api'
import { errorText, indianMobile, isPincode, money, states } from '../lib/store'
import { Dialog } from './ui'

export type Delivery = { customer_name: string; phone: string; shipping_address: { address: string; city: string; state: string; pincode: string } }
type Props = { user: ApiUser; total: number; count: number; paysOnline: boolean; onPlace: (d: Delivery) => Promise<void>; onClose: () => void }

export default function Checkout({ user, total, count, paysOnline, onPlace, onClose }: Props) {
  const [form, setForm] = useState({ name: user.full_name, phone: '', address: '', city: '', state: '', pincode: '' })
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [delivers, setDelivers] = useState<boolean | null>(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const errors: Record<string, string> = {
    name: form.name.trim().length < 2 ? 'Enter the name of the person receiving it' : '',
    phone: indianMobile(form.phone) ? '' : 'Enter a 10-digit Indian mobile number',
    address: form.address.trim().length < 8 ? 'Add the house number, street and area' : '',
    city: form.city.trim().length < 2 ? 'Enter the city or town' : '',
    state: form.state ? '' : 'Choose a state',
    pincode: !isPincode(form.pincode) ? 'Enter a 6-digit PIN code' : delivers === false ? 'We don’t deliver to this PIN code yet' : '',
  }
  useEffect(() => {
    setDelivers(null)
    if (!isPincode(form.pincode)) return
    let active = true
    api<{ serviceable: boolean }>('/api/v1/store/pincode/' + form.pincode).then(r => { if (active) setDelivers(r.serviceable) }).catch(() => undefined)
    return () => { active = false }
  }, [form.pincode])
  const field = (key: keyof typeof form) => ({
    value: form[key], 'aria-invalid': Boolean(touched[key] && errors[key]), 'aria-describedby': 'err-' + key,
    onBlur: () => setTouched(t => ({ ...t, [key]: true })),
    onChange: (e: { target: { value: string } }) => setForm(f => ({ ...f, [key]: e.target.value })),
  })
  const note = (key: string) => <small id={'err-' + key} className="field-error">{touched[key] && errors[key]}</small>
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (busy) return
    setTouched({ name: true, phone: true, address: true, city: true, state: true, pincode: true })
    const first = Object.keys(errors).find(k => errors[k])
    if (first) { (e.currentTarget.elements.namedItem(first) as HTMLElement | null)?.focus(); return }
    try {
      setBusy(true); setProblem('')
      await onPlace({ customer_name: form.name.trim(), phone: form.phone, shipping_address: { address: form.address.trim(), city: form.city.trim(), state: form.state, pincode: form.pincode } })
    } catch (error) { setProblem(errorText(error, 'Your order was not placed. Try again.')) } finally { setBusy(false) }
  }
  return <Dialog label="Checkout" onClose={onClose}><h2>Where should it go?</h2>
    <form className="form-grid" noValidate onSubmit={e => void submit(e)}>
      <label className="field wide">Full name<input name="name" autoComplete="name" {...field('name')} />{note('name')}</label>
      <label className="field">Mobile number<span className="prefixed"><span>+91</span><input name="phone" type="tel" inputMode="tel" autoComplete="tel-national" {...field('phone')} /></span>{note('phone')}</label>
      <label className="field">PIN code<input name="pincode" inputMode="numeric" maxLength={6} autoComplete="postal-code" {...field('pincode')} />{delivers && !errors.pincode ? <small className="field-ok"><CheckCircleIcon weight="fill" />We deliver here</small> : note('pincode')}</label>
      <label className="field wide">Address<textarea name="address" rows={2} autoComplete="street-address" placeholder="House number, street, area" {...field('address')} />{note('address')}</label>
      <label className="field">City or town<input name="city" autoComplete="address-level2" {...field('city')} />{note('city')}</label>
      <label className="field">State<select name="state" autoComplete="address-level1" {...field('state')}><option value="">Choose</option>{states.map(s => <option key={s}>{s}</option>)}</select>{note('state')}</label>
      <p className="hint wide">Order updates are linked to {user.email}.</p>
      {problem && <p className="warn wide" role="alert"><WarningCircleIcon weight="fill" />{problem}</p>}
      <div className="wide total-line"><span>{count} {count === 1 ? 'gift' : 'gifts'}</span><b>{money(total)}</b></div>
      {!paysOnline && <p className="hint wide">Nothing is charged now. Online payment isn’t available yet, so your order is saved as unpaid.</p>}
      <button className="btn btn-main wide" disabled={busy}>{busy ? 'Placing your order' : paysOnline ? 'Place order and pay' : 'Place order'}</button>
    </form></Dialog>
}

type RazorpayReply = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }
type RazorpayWindow = Window & { Razorpay?: new (options: object) => { open: () => void } }
/** Opens Razorpay. Resolves with the paid order, or null when the shopper closes the window. */
export async function payForOrder(order: ApiOrder, token: string): Promise<ApiOrder | null> {
  const start = await api<{ key_id: string; razorpay_order_id: string; amount: number; currency: string }>(`/api/v1/orders/${order.id}/payment`, { method: 'POST' }, token)
  const w = window as RazorpayWindow
  if (!w.Razorpay) await new Promise<void>((resolve, reject) => {
    const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'
    s.onload = () => resolve(); s.onerror = () => { s.remove(); reject(new Error('The payment window could not load. Your order is saved; try paying again.')) }
    document.head.append(s)
  })
  return new Promise((resolve, reject) => new w.Razorpay!({
    key: start.key_id, order_id: start.razorpay_order_id, amount: start.amount, currency: start.currency, name: 'Shoppy', description: order.order_number,
    prefill: { name: order.customer_name, email: order.email, contact: order.phone }, theme: { color: '#C9155B' }, modal: { ondismiss: () => resolve(null) },
    handler: (reply: RazorpayReply) => { api<ApiOrder>(`/api/v1/orders/${order.id}/payment/verify`, { method: 'POST', body: JSON.stringify(reply) }, token).then(resolve, reject) },
  }).open())
}
