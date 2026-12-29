import { useEffect, useState } from 'react'
import { DatabaseIcon, EyeIcon, EyeSlashIcon } from '@phosphor-icons/react'
import { api, type ApiOrder, type ApiReview, type ApiUser } from '../lib/api'
import { business, errorText, money, policies } from '../lib/store'
import { Stars } from '../product/Reviews'
import { Empty, useUi } from '../components/ui'

export function Customers({ orders, token }: { orders: ApiOrder[]; token: string }) {
  const [reviews, setReviews] = useState(false)
  const people = [...new Set(orders.map(o => o.email))].map(email => { const mine = orders.filter(o => o.email === email); return { email, name: mine[0].customer_name, phone: mine[0].phone, count: mine.length, spent: mine.filter(o => o.status !== 'cancelled').reduce((n, o) => n + Number(o.subtotal), 0) } }).sort((a, b) => b.spent - a.spent)
  return <><h1>Customers</h1><div className="choices"><button className="chip" aria-pressed={!reviews} onClick={() => setReviews(false)}>People</button><button className="chip" aria-pressed={reviews} onClick={() => setReviews(true)}>Reviews</button></div>{reviews ? <ReviewDesk token={token} /> : !people.length ? <Empty art="print-cat" title="No customers yet"><p>People appear here after their first order.</p></Empty> : <div className="card table-scroll"><table><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Orders</th><th>Order value</th></tr></thead><tbody>{people.map(p => <tr key={p.email}><td><b>{p.name}</b></td><td>{p.phone || 'None'}</td><td>{p.email}</td><td>{p.count}</td><td>{money(p.spent)}</td></tr>)}</tbody></table></div>}</>
}

export function ReviewDesk({ token }: { token: string }) {
  const { notify } = useUi()
  const [list, setList] = useState<ApiReview[] | null>(null)
  const [replies, setReplies] = useState<Record<string, string>>({})
  useEffect(() => { api<ApiReview[]>('/api/v1/admin/reviews', {}, token).then(setList).catch(e => { setList([]); notify(errorText(e, 'Reviews could not be loaded.')) }) }, [token, notify])
  const save = async (r: ApiReview, patch: { hidden?: boolean; reply?: string }) => {
    try { const next = await api<ApiReview>('/api/v1/admin/reviews/' + r.id, { method: 'PATCH', body: JSON.stringify({ hidden: r.hidden ?? false, reply: r.reply, ...patch }) }, token); setList(l => l!.map(x => x.id === r.id ? next : x)); setReplies(({ [r.id]: _, ...rest }) => rest); notify(patch.reply != null ? 'Reply saved' : next.hidden ? 'Review hidden' : 'Review showing') } catch (e) { notify(errorText(e, 'That was not saved.')) }
  }
  if (!list) return <p role="status">Loading reviews</p>
  if (!list.length) return <Empty art="cushion" title="No reviews yet"><p>Buyers can review a gift once you mark their order delivered.</p></Empty>
  return <><p className="hint">Hide only spam, abuse or private details. Hiding honest criticism misleads shoppers; reply to it instead.</p>{list.map(r => <article className="card review" key={r.id}><header><Stars value={r.rating} /><b>{r.author_name}</b><span>{r.product_name}</span>{r.hidden && <span className="tag">Hidden</span>}</header>{r.title && <h4>{r.title}</h4>}{r.text && <p>{r.text}</p>}
    <label className="field">Your reply<textarea rows={2} maxLength={2000} value={replies[r.id] ?? r.reply} onChange={e => setReplies({ ...replies, [r.id]: e.target.value })} /></label>
    <div className="choices"><button className="btn btn-soft" disabled={replies[r.id] == null || replies[r.id] === r.reply} onClick={() => void save(r, { reply: replies[r.id] })}>Save reply</button><button className="btn btn-quiet" onClick={() => void save(r, { hidden: !r.hidden })}>{r.hidden ? <><EyeIcon weight="duotone" />Show</> : <><EyeSlashIcon weight="duotone" />Hide</>}</button></div></article>)}</>
}

export function Settings({ token, user }: { token: string; user: ApiUser }) {
  const { notify, confirm } = useUi()
  const [people, setPeople] = useState<ApiUser[]>([])
  const [pays, setPays] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api<ApiUser[]>('/api/v1/admin/users', {}, token).then(setPeople).catch(e => notify(errorText(e, 'Accounts could not be loaded.')))
    api<{ payments_enabled: boolean }>('/api/v1/store/config').then(c => setPays(c.payments_enabled)).catch(() => undefined)
  }, [token, notify])
  const changeRole = async (p: ApiUser, role: ApiUser['role']) => {
    if (!await confirm({ title: role === 'admin' ? `Make ${p.full_name} an administrator?` : `Remove admin access from ${p.full_name}?`, detail: role === 'admin' ? 'They will be able to change products, prices, orders and other people’s access.' : 'They keep their customer account.', action: role === 'admin' ? 'Make administrator' : 'Remove access', danger: role !== 'admin' })) return
    try { const next = await api<ApiUser>(`/api/v1/admin/users/${p.id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }, token); setPeople(l => l.map(x => x.id === next.id ? next : x)); notify('Access updated') } catch (e) { notify(errorText(e, 'Access was not changed.')) }
  }
  const storage = async () => {
    if (!await confirm({ title: 'Set up photo storage?', detail: 'This creates the private bucket if it is missing and lets the shop upload to it.', action: 'Set up storage' })) return
    try { setBusy(true); const r = await api<{ created: boolean }>('/api/v1/admin/storage/initialize', { method: 'POST' }, token); notify(r.created ? 'Photo storage created' : 'Photo storage is working') } catch (e) { notify(errorText(e, 'Photo storage could not be set up.')) } finally { setBusy(false) }
  }
  const missing = [...Object.entries(business).filter(([k, v]) => !v && k !== 'gstin').map(([k]) => k), ...Object.values(policies).filter(p => p.title !== policies.contact.title && !p.paragraphs.length).map(p => p.title)]
  return <><h1>Settings</h1><div className="two">
    <section className="card"><h2>Photo storage</h2><p>Customer photos and print files are kept in a private bucket.</p><button className="btn btn-soft" disabled={busy} onClick={() => void storage()}><DatabaseIcon weight="duotone" />{busy ? 'Checking' : 'Set up or check storage'}</button></section>
    <section className="card"><h2>Online payment</h2><p>{pays ? 'Razorpay is switched on.' : 'Off. Orders are saved as unpaid until the Razorpay keys are added to the server.'}</p></section></div>
    {missing.length > 0 && <section className="card"><h2>Before you take real orders</h2><p>{missing.length} business and policy details are still blank. They live in src/lib/store.ts.</p></section>}
    <section className="card"><h2>People and access</h2><ul className="rows">{people.map(p => <li key={p.id}><div className="rows-name"><b>{p.full_name}</b><small>{p.email}</small></div><select aria-label={'Access for ' + p.email} value={p.role} disabled={p.id === user.id} onChange={e => void changeRole(p, e.target.value as ApiUser['role'])}><option value="customer">Customer</option><option value="admin">Administrator</option></select></li>)}</ul></section></>
}
