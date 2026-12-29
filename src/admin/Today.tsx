import { useMemo, useState } from 'react'
import { CheckCircleIcon, WarningIcon } from '@phosphor-icons/react'
import type { ApiOrder } from '../lib/api'
import type { Product } from '../data/products'
import { money } from '../lib/store'
import type { AdminTab } from './Admin'

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

/** One series, one colour: order value per day, with a table for anyone who prefers numbers. */
function DailyOrders({ orders }: { orders: ApiOrder[] }) {
  const [span, setSpan] = useState(14)
  const [at, setAt] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const days = useMemo(() => Array.from({ length: span }, (_, i) => {
    const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - (span - 1 - i))
    const list = orders.filter(o => o.status !== 'cancelled' && dayKey(new Date(o.created_at)) === dayKey(date))
    return { label: date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), value: list.reduce((n, o) => n + Number(o.subtotal), 0), count: list.length }
  }), [orders, span])
  const peak = Math.max(...days.map(d => d.value), 1), step = 10 ** Math.floor(Math.log10(peak)), top = Math.ceil(peak / step * 2) / 2 * step
  const focus = at == null ? null : days[at]
  return <section className="card chart"><div className="card-head"><h2>Order value by day</h2><div className="choices"><button className="chip" aria-pressed={span === 14} onClick={() => { setSpan(14); setAt(null) }}>14 days</button><button className="chip" aria-pressed={span === 30} onClick={() => { setSpan(30); setAt(null) }}>30 days</button><button className="chip" aria-pressed={table} onClick={() => setTable(t => !t)}>Table</button></div></div>
    {table ? <div className="table-scroll"><table><thead><tr><th>Day</th><th>Orders</th><th>Value</th></tr></thead><tbody>{[...days].reverse().map(d => <tr key={d.label}><td>{d.label}</td><td>{d.count}</td><td>{money(d.value)}</td></tr>)}</tbody></table></div>
      : <div className="bars-box"><div className="bars-axis"><span>{money(top)}</span><span>{money(top / 2)}</span><span>₹0</span></div>
        <div className="bars" onPointerLeave={() => setAt(null)}>{days.map((d, i) => <button key={d.label} className="bar" aria-label={`${d.label}: ${money(d.value)}, ${d.count} orders`} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)}><span style={{ height: `${d.value / top * 100}%` }} /></button>)}
          {focus && <div className="bar-tip" style={{ left: `clamp(56px, ${(at! + .5) / span * 100}%, calc(100% - 56px))` }}><b>{money(focus.value)}</b>{focus.count} {focus.count === 1 ? 'order' : 'orders'}, {focus.label}</div>}</div>
        <div className="bars-days"><span>{days[0].label}</span><span>{days[Math.floor(span / 2)].label}</span><span>{days[span - 1].label}</span></div></div>}
  </section>
}

export default function Today({ orders, products, name, go }: { orders: ApiOrder[]; products: Product[]; name: string; go: (t: AdminTab) => void }) {
  const live = orders.filter(o => o.status !== 'cancelled'), low = products.filter(p => p.stock <= 5 && !p.isDemo).sort((a, b) => a.stock - b.stock)
  const make = orders.filter(o => o.status === 'confirmed' || o.status === 'preparing').length, fresh = orders.filter(o => o.status === 'new').length
  const unpaid = live.filter(o => o.payment_status !== 'paid'), samples = products.filter(p => p.isDemo).length
  const jobs: { text: string; tab: AdminTab; action: string }[] = [
    ...(fresh ? [{ text: `${fresh} new ${fresh === 1 ? 'order needs' : 'orders need'} confirming`, tab: 'orders' as const, action: 'Confirm' }] : []),
    ...(make ? [{ text: `${make} ${make === 1 ? 'order' : 'orders'} to make and send`, tab: 'orders' as const, action: 'Open board' }] : []),
    ...(low.length ? [{ text: `${low.length} ${low.length === 1 ? 'product is' : 'products are'} running out`, tab: 'products' as const, action: 'Restock' }] : []),
    ...(samples ? [{ text: `${samples} sample products are showing in the shop`, tab: 'products' as const, action: 'Review' }] : []),
  ]
  const best = useMemo(() => { const m = new Map<string, number>(); live.forEach(o => o.items.forEach(i => m.set(i.product_name, (m.get(i.product_name) ?? 0) + i.quantity))); return [...m].sort((a, b) => b[1] - a[1]).slice(0, 5) }, [orders])
  return <><h1>Hello, {name.split(' ')[0]}</h1>
    <section className="card jobs"><h2>To do</h2>{jobs.length ? <ul>{jobs.map(j => <li key={j.text}><span>{j.text}</span><button className="btn btn-soft" onClick={() => go(j.tab)}>{j.action}</button></li>)}</ul> : <p className="field-ok"><CheckCircleIcon weight="fill" />All caught up.</p>}</section>
    <div className="stats"><div><span>Order value</span><b>{money(live.reduce((n, o) => n + Number(o.subtotal), 0))}</b></div><div><span>Orders</span><b>{live.length}</b></div><div><span>Awaiting payment</span><b>{money(unpaid.reduce((n, o) => n + Number(o.subtotal), 0))}</b></div><div><span>Average order</span><b>{money(live.length ? Math.round(live.reduce((n, o) => n + Number(o.subtotal), 0) / live.length) : 0)}</b></div></div>
    <DailyOrders orders={orders} />
    <div className="two"><section className="card"><h2>Running out</h2>{low.length ? <ul className="plain">{low.slice(0, 6).map(p => <li key={p.id}><img src={p.image} alt="" /><span>{p.name}</span><b className={p.stock ? 'amber' : 'red'}><WarningIcon weight="fill" />{p.stock ? p.stock + ' left' : 'Sold out'}</b></li>)}</ul> : <p className="hint">Every product has more than 5 in stock.</p>}</section>
      <section className="card"><h2>Most ordered</h2>{best.length ? <ul className="plain">{best.map(([n, c]) => <li key={n}><span>{n}</span><b>{c}</b></li>)}</ul> : <p className="hint">This fills in with your first order.</p>}</section></div></>
}
