import { useState } from 'react'
import { ArrowRightIcon, ArrowsClockwiseIcon, DownloadSimpleIcon, MagnifyingGlassIcon } from '@phosphor-icons/react'
import { api, privateImageUrl, type ApiOrder, type OrderStatus } from '../lib/api'
import { errorText, money } from '../lib/store'
import { Dialog, Empty, useUi } from '../components/ui'
import { PrivateImage } from '../components/Panels'
import { nextStatuses, statusLabel } from './Admin'

const columns: OrderStatus[] = ['new', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled']

export default function Orders({ orders, token, onChange, onRefresh }: { orders: ApiOrder[]; token: string; onChange: (o: ApiOrder) => void; onRefresh: () => Promise<void> }) {
  const { notify, confirm } = useUi()
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState('')
  const [held, setHeld] = useState<ApiOrder | null>(null)
  const [over, setOver] = useState<OrderStatus | null>(null)
  const [shipping, setShipping] = useState<ApiOrder | null>(null)
  const [parcel, setParcel] = useState({ courier: '', tracking: '' })
  const [busy, setBusy] = useState(false)
  const open = orders.find(o => o.id === openId)
  const words = query.trim().toLowerCase()
  const list = orders.filter(o => !words || `${o.order_number} ${o.customer_name} ${o.email} ${o.phone} ${o.tracking_number}`.toLowerCase().includes(words))

  const save = async (o: ApiOrder, status: OrderStatus, extra = {}) => {
    if (busy) return
    try { setBusy(true); onChange(await api<ApiOrder>(`/api/v1/admin/orders/${o.id}/status`, { method: 'PATCH', body: JSON.stringify({ status, ...extra }) }, token)); setShipping(null); notify(`${o.order_number} moved to ${statusLabel[status]}`) }
    catch (e) { notify(errorText(e, 'The order was not moved.')) } finally { setBusy(false) }
  }
  const moveTo = async (o: ApiOrder, status: OrderStatus) => {
    if (o.status === status) return
    if (!nextStatuses[o.status].includes(status)) { notify(`An order can’t go from ${statusLabel[o.status]} to ${statusLabel[status]}.`); return }
    if (status === 'shipped') { setParcel({ courier: o.courier, tracking: o.tracking_number }); setShipping(o); return }
    const cancel = status === 'cancelled'
    if (await confirm({ title: cancel ? `Cancel ${o.order_number}?` : `Move ${o.order_number} to ${statusLabel[status]}?`, detail: cancel ? `The items go back into stock and this can’t be undone.${o.payment_status === 'paid' ? ' This order is paid, so refund it in Razorpay as well.' : ''}` : `${o.customer_name} will see this in their orders.`, action: cancel ? 'Cancel order' : 'Move order', danger: cancel })) await save(o, status)
  }
  const download = async (key: string) => { const tab = window.open('', '_blank'); try { const url = await privateImageUrl(key, token); if (tab) { tab.opener = null; tab.location.href = url } } catch (e) { tab?.close(); notify(errorText(e, 'That file could not be opened.')) } }
  const sourceKeys = (item: ApiOrder['items'][number]) => { const extra = item.design_metadata?.source_photo_keys; return Array.isArray(extra) && extra.length ? extra.filter((k): k is string => typeof k === 'string') : [item.source_photo_key].filter(Boolean) }

  return <><div className="admin-head"><h1>Orders</h1><label className="search"><MagnifyingGlassIcon weight="bold" /><input type="search" aria-label="Search orders" placeholder="Order, name or phone" value={query} onChange={e => setQuery(e.target.value)} /></label><button className="btn btn-soft" onClick={() => void onRefresh()}><ArrowsClockwiseIcon weight="bold" />Refresh</button></div>
    {!orders.length ? <Empty art="gift" title="No orders yet"><p>New orders land here, ready to confirm.</p></Empty> : <div className={'board' + (held ? ' is-dragging' : '')}>{columns.map(status => { const here = list.filter(o => o.status === status); const allowed = held && nextStatuses[held.status].includes(status); return <section key={status} className={`lane lane-${status}` + (allowed ? ' can-drop' : '') + (over === status && allowed ? ' is-over' : '')}
      onDragOver={e => { if (allowed) { e.preventDefault(); setOver(status) } }} onDragLeave={() => setOver(null)} onDrop={e => { e.preventDefault(); setOver(null); if (held) void moveTo(held, status); setHeld(null) }}>
      <h2>{statusLabel[status]}<span>{here.length}</span></h2>
      {here.map(o => { const next = nextStatuses[o.status].find(s => s !== 'cancelled'); return <article key={o.id} className="ticket" draggable={nextStatuses[o.status].length > 0} onDragStart={e => { setHeld(o); e.dataTransfer.setData('text/plain', o.order_number) }} onDragEnd={() => { setHeld(null); setOver(null) }}>
        <button className="ticket-open" onClick={() => setOpenId(o.id)}><b>{o.customer_name}</b><span>{money(Number(o.subtotal))}</span><small>{o.order_number}</small><small>{o.items.map(i => `${i.quantity} × ${i.product_name}`).join(', ')}</small></button>
        <div className="ticket-foot"><span className={'pay ' + (o.payment_status === 'paid' ? 'is-paid' : '')}>{o.payment_status === 'paid' ? 'Paid' : 'Unpaid'}</span>{next && <button className="btn btn-soft" disabled={busy} onClick={() => void moveTo(o, next)}>{statusLabel[next]}<ArrowRightIcon weight="bold" /></button>}</div></article> })}
      {!here.length && <p className="lane-empty">None</p>}</section> })}</div>}

    {open && <Dialog label={'Order ' + open.order_number} variant="wide" onClose={() => setOpenId('')}><h2>{open.order_number}</h2><p>{statusLabel[open.status]}, {open.payment_status}. Placed {new Date(open.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}.</p>
      <dl className="facts"><div><dt>Customer</dt><dd>{open.customer_name}</dd></div><div><dt>Phone</dt><dd><a href={'tel:' + open.phone}>{open.phone}</a></dd></div><div><dt>Email</dt><dd><a href={'mailto:' + open.email}>{open.email}</a></dd></div><div><dt>Deliver to</dt><dd>{Object.values(open.shipping_address ?? {}).filter(Boolean).join(', ')}</dd></div>{open.tracking_number && <div><dt>{open.courier || 'Courier'}</dt><dd>{open.tracking_number}</dd></div>}</dl>
      <ul className="order-lines">{open.items.map(i => <li key={i.id}>{i.preview_key && <PrivateImage imageKey={i.preview_key} token={token} alt="Design the customer approved" />}<div><b>{i.quantity} × {i.product_name}</b><span>{money(Number(i.unit_price) * i.quantity)}</span>{i.template_name && <small>Frame: {i.template_name}</small>}{i.personalisation_text && <small>“{i.personalisation_text}”</small>}
        {i.print_artwork_key && <div className="choices"><button className="btn btn-soft" onClick={() => void download(i.print_artwork_key)}><DownloadSimpleIcon weight="bold" />Print file</button>{sourceKeys(i).map((k, n) => <button key={k} className="btn btn-quiet" onClick={() => void download(k)}>Photo {n + 1}</button>)}</div>}</div></li>)}</ul>
      <div className="total-line"><span>Total</span><b>{money(Number(open.subtotal))}</b></div>
      <div className="row-end">{nextStatuses[open.status].map(s => <button key={s} disabled={busy} className={'btn ' + (s === 'cancelled' ? 'btn-quiet' : 'btn-main')} onClick={() => void moveTo(open, s)}>{s === 'cancelled' ? 'Cancel order' : 'Move to ' + statusLabel[s]}</button>)}</div></Dialog>}
    {shipping && <Dialog label="Ship order" onClose={() => setShipping(null)}><h2>Ship {shipping.order_number}</h2><form className="stack" onSubmit={e => { e.preventDefault(); void save(shipping, 'shipped', { courier: parcel.courier, tracking_number: parcel.tracking }) }}>
      <label className="field">Courier<input maxLength={80} value={parcel.courier} onChange={e => setParcel({ ...parcel, courier: e.target.value })} /></label><label className="field">Tracking number<input maxLength={80} value={parcel.tracking} onChange={e => setParcel({ ...parcel, tracking: e.target.value })} /><small>The customer sees both. You can leave them blank for hand delivery.</small></label><button className="btn btn-main" disabled={busy}>Mark as shipped</button></form></Dialog>}</>
}
