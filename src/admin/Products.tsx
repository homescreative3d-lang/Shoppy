import { useState } from 'react'
import { ArchiveIcon, CopyIcon, MagnifyingGlassIcon, PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react'
import { api, type ApiProduct } from '../lib/api'
import { noDetails, toProduct, type Product } from '../data/products'
import { errorText, money } from '../lib/store'
import { useUi } from '../components/ui'
import ProductEditor from './ProductEditor'

const payload = (p: Product) => ({ name: p.name.trim(), description: p.description.trim(), category: p.category.trim(), price: p.price, old_price: p.oldPrice ?? null, rating: p.rating, tag: p.tag?.trim() || null, image_url: p.image, stock: p.stock, is_demo: p.isDemo, gallery: p.gallery, details: p.details, model_shape: p.modelShape })
const blank: Product = { id: '', name: '', description: '', category: '', price: 0, rating: 0, image: '', stock: 10, isDemo: false, gallery: [], details: noDetails, modelShape: 'none', reviewAverage: null, reviewCount: 0 }

/** A number you can change in place. Enter or leaving the box saves it; Escape puts it back. */
function QuickNumber({ label, value, min, onSave }: { label: string; value: number; min: number; onSave: (n: number) => Promise<boolean> }) {
  const [text, setText] = useState<string | null>(null)
  const commit = async () => { if (text == null) return; const n = Number(text); if (text.trim() !== '' && Number.isFinite(n) && n >= min && n !== value) await onSave(n); setText(null) }
  return <input className="quick" type="number" aria-label={label} min={min} value={text ?? value} onChange={e => setText(e.target.value)} onBlur={() => void commit()} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setText(null) }} />
}

export default function Products({ products, token, onChange }: { products: Product[]; token: string; onChange: (next: (list: Product[]) => Product[]) => void }) {
  const { notify, confirm } = useUi()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [draft, setDraft] = useState<Product | null>(null)
  const [busy, setBusy] = useState(false)
  const list = products.filter(p => `${p.name} ${p.category}`.toLowerCase().includes(query.trim().toLowerCase()) && (filter === 'all' || (filter === 'low' ? p.stock <= 5 : p.isDemo)))
  const categories = [...new Set(products.map(p => p.category))]

  const save = async (p: Product) => {
    try {
      setBusy(true)
      const saved = toProduct(await api<ApiProduct>('/api/v1/admin/products' + (p.id ? '/' + p.id : ''), { method: p.id ? 'PATCH' : 'POST', body: JSON.stringify(payload(p)) }, token))
      if (p.id) { saved.reviewAverage = p.reviewAverage; saved.reviewCount = p.reviewCount }
      onChange(all => p.id ? all.map(x => x.id === p.id ? saved : x) : [saved, ...all]); notify(saved.name + ' saved'); return true
    } catch (e) { notify(errorText(e, 'The product was not saved.')); return false } finally { setBusy(false) }
  }
  const quickPrice = async (p: Product, price: number) => {
    if (p.oldPrice && price >= p.oldPrice) { notify('The price must stay below the old price of ' + money(p.oldPrice) + '.'); return false }
    return await confirm({ title: `Change the price of ${p.name}?`, detail: `${money(p.price)} becomes ${money(price)} for new orders.`, action: 'Change price' }) && save({ ...p, price })
  }
  const archive = async (p: Product) => {
    if (!await confirm({ title: `Remove ${p.name} from the shop?`, detail: 'Past orders keep it. Customers will no longer see it.', action: 'Remove', danger: true })) return
    try { await api('/api/v1/admin/products/' + p.id, { method: 'DELETE' }, token); onChange(all => all.filter(x => x.id !== p.id)); notify(p.name + ' removed') } catch (e) { notify(errorText(e, 'The product was not removed.')) }
  }
  return <><div className="admin-head"><h1>Products</h1><label className="search"><MagnifyingGlassIcon weight="bold" /><input type="search" aria-label="Search products" placeholder="Search products" value={query} onChange={e => setQuery(e.target.value)} /></label><button className="btn btn-main" onClick={() => setDraft(blank)}><PlusIcon weight="bold" />Add product</button></div>
    <div className="choices">{[['all', 'All'], ['low', '5 or fewer in stock'], ['sample', 'Samples']].map(([id, label]) => <button key={id} className="chip" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}</div>
    <ul className="rows">{list.map(p => <li key={p.id}><img src={p.image} alt="" loading="lazy" /><div className="rows-name"><b>{p.name}</b><small>{p.category}{p.isDemo && <span className="tag tag-sample">Sample</span>}</small></div>
      <label className="rows-num">Price ₹<QuickNumber label={'Price of ' + p.name} value={p.price} min={1} onSave={n => quickPrice(p, n)} /></label><label className={'rows-num' + (p.stock <= 5 ? ' is-low' : '')}>Stock<QuickNumber label={'Stock of ' + p.name} value={p.stock} min={0} onSave={n => save({ ...p, stock: Math.round(n) })} /></label>
      <div className="rows-act"><button className="icon-btn" aria-label={'Edit ' + p.name} onClick={() => setDraft(p)}><PencilSimpleIcon weight="duotone" /></button><button className="icon-btn" aria-label={'Copy ' + p.name} onClick={() => setDraft({ ...p, id: '', name: p.name + ' copy', reviewAverage: null, reviewCount: 0 })}><CopyIcon weight="duotone" /></button><button className="icon-btn" aria-label={'Remove ' + p.name} onClick={() => void archive(p)}><ArchiveIcon weight="duotone" /></button></div></li>)}</ul>
    {!list.length && <p className="hint">No products match.</p>}
    {draft && <ProductEditor key={draft.id || 'new'} product={draft} categories={categories} token={token} busy={busy} onSave={save} onClose={() => setDraft(null)} />}</>
}
