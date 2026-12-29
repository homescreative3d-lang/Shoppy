import { useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import { CheckIcon, MinusIcon, PlusIcon, TrashIcon, WarningCircleIcon } from '@phosphor-icons/react'
import type { Product } from '../data/products'
import type { DesignResult } from '../studio/Studio'
import { api, authLogin, authRegister, privateImageUrl, type ApiOrder, type ApiUser, type AuthResponse, type OrderStatus } from '../lib/api'
import { business, errorText, money, policies, type PolicyId } from '../lib/store'
import { Dialog, Empty } from './ui'
import { Price } from './ProductCard'

export type CartLine = { id: string; productId: string; quantity: number; message: string; design?: DesignResult }
export type BagRow = CartLine & { product: Product }

export function Bag({ rows, total, onQuantity, onCheckout, onClose }: { rows: BagRow[]; total: number; onQuantity: (id: string, quantity: number) => void; onCheckout: () => void; onClose: () => void }) {
  return <Dialog label="Your bag" variant="drawer" onClose={onClose}><h2>Your bag</h2>
    {rows.length === 0 ? <Empty art="gift" title="Nothing in here yet"><button className="btn btn-main" onClick={onClose}>Find a gift</button></Empty> : <>
      <ul className="bag-list">{rows.map(r => <li key={r.id}><img src={r.design?.previewDataUrl || r.product.image} alt="" /><div><b>{r.product.name}</b>
        {r.design && <small>{r.design.templateName}</small>}{r.message && <small>“{r.message}”</small>}
        <div className="stepper"><button aria-label="One fewer" onClick={() => onQuantity(r.id, r.quantity - 1)}><MinusIcon weight="bold" /></button><span>{r.quantity}</span><button aria-label="One more" disabled={r.quantity >= Math.min(20, r.product.stock)} onClick={() => onQuantity(r.id, r.quantity + 1)}><PlusIcon weight="bold" /></button>
          <button className="stepper-remove" aria-label={'Remove ' + r.product.name} onClick={() => onQuantity(r.id, 0)}><TrashIcon weight="duotone" /></button></div></div><b>{money(r.product.price * r.quantity)}</b></li>)}</ul>
      <div className="drawer-foot"><div className="total-line"><span>Subtotal</span><b>{money(total)}</b></div><button className="btn btn-main" onClick={onCheckout}>Check out</button></div></>}
  </Dialog>
}

export function Saved({ products, onOpen, onClose }: { products: Product[]; onOpen: (p: Product) => void; onClose: () => void }) {
  return <Dialog label="Saved gifts" variant="drawer" onClose={onClose}><h2>Saved gifts</h2>
    {products.length === 0 ? <Empty art="cushion" title="No saved gifts"><p>Tap the heart on a gift to keep it here.</p></Empty>
      : <ul className="bag-list">{products.map(p => <li key={p.id}><img src={p.image} alt="" /><div><b>{p.name}</b><Price product={p} /></div><button className="btn btn-soft" onClick={() => onOpen(p)}>View</button></li>)}</ul>}
  </Dialog>
}

export function Account({ onDone, onClose }: { onDone: (r: AuthResponse) => void; onClose: () => void }) {
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (creating && form.name.trim().length < 2) { setProblem('Enter your name.'); return }
    if (creating && form.password.length < 10) { setProblem('Use at least 10 characters for your password.'); return }
    try { setBusy(true); setProblem(''); onDone(creating ? await authRegister(form.name.trim(), form.email.trim(), form.password) : await authLogin(form.email.trim(), form.password)) }
    catch (error) { setProblem(errorText(error, 'Sign-in did not work. Try again.')) } finally { setBusy(false) }
  }
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [key]: e.target.value }))
  return <Dialog label={creating ? 'Create account' : 'Sign in'} onClose={onClose}><h2>{creating ? 'Create your account' : 'Sign in'}</h2>
    <form className="stack" onSubmit={e => void submit(e)}>
      {creating && <label className="field">Full name<input autoComplete="name" required value={form.name} onChange={set('name')} /></label>}
      <label className="field">Email<input type="email" autoComplete="email" required value={form.email} onChange={set('email')} /></label>
      <label className="field">Password<input type="password" autoComplete={creating ? 'new-password' : 'current-password'} required value={form.password} onChange={set('password')} />{creating && <small>At least 10 characters</small>}</label>
      {problem && <p className="warn" role="alert"><WarningCircleIcon weight="fill" />{problem}</p>}
      <button className="btn btn-main" disabled={busy}>{busy ? 'One moment' : creating ? 'Create account' : 'Sign in'}</button>
      <button type="button" className="btn btn-quiet" onClick={() => { setCreating(c => !c); setProblem('') }}>{creating ? 'I already have an account' : 'Create an account'}</button>
    </form></Dialog>
}

const path: OrderStatus[] = ['new', 'confirmed', 'preparing', 'shipped', 'delivered']
const pathLabel: Record<OrderStatus, string> = { new: 'Placed', confirmed: 'Confirmed', preparing: 'Being made', shipped: 'On its way', delivered: 'Delivered', cancelled: 'Cancelled' }

/** Private pictures are signed on demand, only once they are about to be seen. */
export function PrivateImage({ imageKey, token, alt }: { imageKey: string; token: string; alt: string }) {
  const [src, setSrc] = useState('')
  useEffect(() => { let active = true; privateImageUrl(imageKey, token).then(u => { if (active) setSrc(u) }).catch(() => undefined); return () => { active = false } }, [imageKey, token])
  return src ? <img src={src} alt={alt} /> : <span className="img-wait" role="img" aria-label={alt} />
}

export function MyOrders({ user, token, paysOnline, onPay, onReview, onSignOut, onClose }: { user: ApiUser; token: string; paysOnline: boolean; onPay: (o: ApiOrder) => Promise<ApiOrder | null>; onReview: (productId: string) => void; onSignOut: () => void; onClose: () => void }) {
  const [orders, setOrders] = useState<ApiOrder[] | null>(null)
  const [problem, setProblem] = useState('')
  const load = () => { setProblem(''); api<ApiOrder[]>('/api/v1/orders?email=' + encodeURIComponent(user.email), {}, token).then(list => setOrders(list.filter(o => o.email === user.email))).catch(e => setProblem(errorText(e, 'Your orders could not be loaded.'))) }
  useEffect(load, [user.email, token])
  return <Dialog label="Your orders" variant="drawer" onClose={onClose}><h2>Your orders</h2><p className="hint">{user.full_name}, {user.email} <button className="link" onClick={onSignOut}>Sign out</button></p>
    {problem && <p className="warn"><WarningCircleIcon weight="fill" />{problem} <button className="link" onClick={load}>Try again</button></p>}
    {!orders && !problem && <p>Loading your orders</p>}
    {orders?.length === 0 && <Empty art="gift" title="No orders yet"><button className="btn btn-main" onClick={onClose}>Find a gift</button></Empty>}
    {orders?.map(o => { const at = path.indexOf(o.status); return <article className="my-order" key={o.id}>
      <header><b>{o.order_number}</b><span>{new Date(o.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</span><b>{money(Number(o.subtotal))}</b></header>
      {o.status === 'cancelled' ? <p className="warn">This order was cancelled.</p> : <div className="track-box" style={{ '--at': at } as CSSProperties}><div className="track-parcel" aria-hidden="true"><img src="/real/gift.webp" alt="" /></div><ol className="track">{path.map((s, i) => <li key={s} className={i <= at ? 'is-done' : ''} aria-current={i === at ? 'step' : undefined}><span>{i <= at && <CheckIcon weight="bold" />}</span>{pathLabel[s]}</li>)}</ol></div>}
      {o.tracking_number && <p>{o.courier} tracking number <b>{o.tracking_number}</b></p>}
      <ul>{o.items.map(i => <li key={i.id}>{i.preview_key && <PrivateImage imageKey={i.preview_key} token={token} alt={'Your design for ' + i.product_name} />}{i.quantity} × {i.product_name}{i.personalisation_text && `, “${i.personalisation_text}”`}{o.status === 'delivered' && i.product_id && <button className="btn btn-soft" onClick={() => onReview(i.product_id!)}>Review</button>}</li>)}</ul>
      {paysOnline && o.payment_status !== 'paid' && o.status !== 'cancelled' && <button className="btn btn-soft" onClick={() => void onPay(o).then(p => { if (p) load() })}>Pay {money(Number(o.subtotal))}</button>}
      {o.payment_status === 'paid' && <p className="field-ok"><CheckIcon weight="bold" />Paid</p>}
    </article> })}
  </Dialog>
}

export function Policy({ id, onClose }: { id: PolicyId; onClose: () => void }) {
  const p = policies[id]
  const lines = id === 'contact' ? [['Business', business.legalName], ['Address', business.address], ['GSTIN', business.gstin], ['Customer care email', business.careEmail], ['Customer care phone', business.carePhone], ['Hours', business.careHours], ['Grievance officer', business.grievanceOfficer], ['Grievance email', business.grievanceEmail], ['Grievance phone', business.grievancePhone]].filter(x => x[1]) : []
  return <Dialog label={p.title} onClose={onClose}><h2>{p.title}</h2>{lines.length > 0 && <dl className="facts">{lines.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}{p.paragraphs.map(t => <p key={t}>{t}</p>)}
    {!lines.length && !p.paragraphs.length && <p>This page isn’t published yet.</p>}</Dialog>
}
