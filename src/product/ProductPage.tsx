import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { CaretLeftIcon, CaretRightIcon, CheckCircleIcon, CubeFocusIcon, HeartIcon, ImagesIcon, MagicWandIcon, MinusIcon, PlusIcon, ShareNetworkIcon, TruckIcon, WarningCircleIcon, ArrowsClockwiseIcon } from '@phosphor-icons/react'
import type { Product } from '../data/products'
import { api, type Picture } from '../lib/api'
import { business, errorText, isPincode, money, readLocal, saveLocal } from '../lib/store'
import { Dialog, useUi } from '../components/ui'
import { Price } from '../components/ProductCard'
import ModelView from './ModelView'
import SpinView from './SpinView'
import Reviews, { Stars } from './Reviews'

type Props = { product: Product; similar: Product[]; customisable: boolean; saved: boolean; token: string; onSave: () => void; onOpen: (p: Product) => void; onSignIn: () => void; onCreate: () => void; onAdd: (message: string, quantity: number, from?: DOMRect) => void; onReviewed: () => void; onClose: () => void }

/** Swipeable photos with tap to zoom. */
function Photos({ pictures, name }: { pictures: Picture[]; name: string }) {
  const rail = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null)
  const go = (i: number) => { setZoom(null); rail.current?.scrollTo({ left: i * rail.current.clientWidth, behavior: 'smooth' }) }
  const spot = (e: MouseEvent) => { const b = e.currentTarget.getBoundingClientRect(); return { x: (e.clientX - b.left) / b.width * 100, y: (e.clientY - b.top) / b.height * 100 } }
  return <div className="photos"><div className="photos-frame"><div className="photos-rail" ref={rail} onScroll={e => { const i = Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth); if (i !== at) { setAt(i); setZoom(null) } }}>
      {pictures.map((p, i) => <button key={p.url + i} aria-label={(zoom ? 'Zoom out of ' : 'Zoom into ') + (p.label || 'photo ' + (i + 1))} tabIndex={i === at ? 0 : -1} className={zoom && i === at ? 'is-zoomed' : ''} onClick={e => setZoom(z => z ? null : spot(e))} onMouseMove={e => { if (zoom) setZoom(spot(e)) }}>
        <img className={i === 0 ? 'detail-pic' : 'photo'} src={p.url} alt={`${name}${p.label ? ', ' + p.label.toLowerCase() : ''}`} loading={i ? 'lazy' : 'eager'} style={zoom && i === at ? { transform: 'scale(2.4)', transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined} /></button>)}</div>
      {pictures.length > 1 && <><button className="icon-btn photos-prev" aria-label="Previous photo" disabled={at === 0} onClick={() => go(at - 1)}><CaretLeftIcon weight="bold" /></button><button className="icon-btn photos-next" aria-label="Next photo" disabled={at === pictures.length - 1} onClick={() => go(at + 1)}><CaretRightIcon weight="bold" /></button></>}
      {pictures[at]?.label && <span className="photos-label">{pictures[at].label}</span>}</div>
    {pictures.length > 1 && <div className="thumbs">{pictures.map((p, i) => <button key={p.url + i} aria-label={'Show ' + (p.label || 'photo ' + (i + 1))} aria-pressed={i === at} onClick={() => go(i)}><img src={p.url} alt="" /></button>)}</div>}</div>
}

const dayAfter = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) }

function DeliveryCheck({ product: p }: { product: Product }) {
  const [pin, setPin] = useState<string>(() => readLocal('shoppy-pincode', ''))
  const [answer, setAnswer] = useState<{ pin: string; ok: boolean } | null>(null)
  const [problem, setProblem] = useState('')
  const check = async (value: string) => { try { setProblem(''); const r = await api<{ serviceable: boolean }>('/api/v1/store/pincode/' + value); setAnswer({ pin: value, ok: r.serviceable }); saveLocal('shoppy-pincode', value) } catch (e) { setProblem(errorText(e, 'We could not check that PIN code.')) } }
  useEffect(() => { if (isPincode(pin)) void check(pin) }, [])
  const d = p.details, make = d.making_days ?? 0, timed = d.delivery_days_min != null && d.delivery_days_max != null
  return <section className="deliver"><h3><TruckIcon weight="duotone" />Delivery</h3>
    <form onSubmit={e => { e.preventDefault(); if (isPincode(pin)) void check(pin); else setProblem('Enter a 6-digit PIN code.') }}><input aria-label="PIN code" inputMode="numeric" maxLength={6} placeholder="PIN code" value={pin} onChange={e => { setPin(e.target.value.replace(/\D/g, '')); setAnswer(null) }} /><button className="btn btn-quiet">Check</button></form>
    {problem && <p className="field-error" role="alert">{problem}</p>}
    {answer && (answer.ok ? <p className="field-ok"><CheckCircleIcon weight="fill" />We deliver to {answer.pin}</p> : <p className="warn"><WarningCircleIcon weight="fill" />We don’t deliver to {answer.pin} yet</p>)}
    {timed && answer?.ok !== false && <p><b>Usually arrives {dayAfter(make + d.delivery_days_min!)} to {dayAfter(make + d.delivery_days_max!)}</b></p>}
    {make > 0 && <p className="hint">Takes {make} {make === 1 ? 'day' : 'days'} to make before it is sent.</p>}</section>
}

export default function ProductPage({ product: p, similar, customisable, saved, token, onSave, onOpen, onSignIn, onCreate, onAdd, onReviewed, onClose }: Props) {
  const { notify } = useUi()
  const all: Picture[] = p.gallery.length ? p.gallery : [{ url: p.image, label: '', angle: null }]
  // Unlabelled angle shots belong to the turning view only; there can be dozens of them.
  const still = all.filter(x => x.label || x.angle == null), pictures = still.length ? still : all
  const spin = all.filter(x => x.angle != null), hasModel = p.modelShape !== 'none'
  const [view, setView] = useState<'photos' | 'model' | 'spin'>('photos')
  const [message, setMessage] = useState('')
  const [quantity, setQuantity] = useState(1)
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => { setView('photos'); setQuantity(1); setMessage(''); top.current?.closest('dialog')?.scrollTo(0, 0) }, [p.id])
  const d = p.details, blocked = p.isDemo || p.stock < 1, saving = p.oldPrice ? Math.round((1 - p.price / p.oldPrice) * 100) : 0
  const share = async () => {
    const url = location.origin + location.pathname + '#/gift/' + encodeURIComponent(p.id)
    try { if (navigator.share) await navigator.share({ title: p.name, url }); else { await navigator.clipboard.writeText(url); notify('Link copied') } } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) notify('The link could not be shared.') }
  }
  const facts: [string, string][] = [['What’s in the box', d.in_box], ['Care', d.care], ['Returns', d.returns]]
  return <Dialog label={p.name} variant="product" onClose={onClose}><div ref={top} className="pp"><div className="pp-top">
    <div className="pp-view">
      {view === 'photos' ? <Photos key={p.id} pictures={pictures} name={p.name} /> : view === 'model' ? <ModelView image={pictures[0].url} shape={p.modelShape} name={p.name} /> : <SpinView pictures={spin} name={p.name} />}
      {(hasModel || spin.length > 2) && <div className="choices pp-modes"><button className="chip" aria-pressed={view === 'photos'} onClick={() => setView('photos')}><ImagesIcon weight="duotone" />Photos</button>{spin.length > 2 && <button className="chip" aria-pressed={view === 'spin'} onClick={() => setView('spin')}><ArrowsClockwiseIcon weight="duotone" />Turn it round</button>}{hasModel && <button className="chip" aria-pressed={view === 'model'} onClick={() => setView('model')}><CubeFocusIcon weight="duotone" />3D view</button>}</div>}
    </div>
    <div className="pp-info">
      <p className="detail-kind">{p.category}</p><h2>{p.name}</h2>
      {p.reviewCount > 0 && <a className="pp-score" href="#reviews" onClick={e => { e.preventDefault(); document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth' }) }}><Stars value={p.reviewAverage!} />{p.reviewAverage!.toFixed(1)}, {p.reviewCount} {p.reviewCount === 1 ? 'review' : 'reviews'}</a>}
      <div className="pp-price"><Price product={p} />{saving > 0 && <span className="tag">{saving}% off</span>}</div>
      {p.description && <p className="pp-text">{p.description}</p>}
      {d.highlights.length > 0 && <ul className="ticks">{d.highlights.map(h => <li key={h}><CheckCircleIcon weight="duotone" />{h}</li>)}</ul>}
      {(p.tag || d.tags.length > 0) && <ul className="tag-row">{p.tag && <li className="tag">{p.tag}</li>}{d.tags.map(t => <li key={t}>{t}</li>)}</ul>}
      {p.isDemo && <p className="hint">This is a sample to show how the shop works. It can’t be ordered.</p>}
      {!p.isDemo && p.stock > 0 && p.stock <= 5 && <p className="warn"><WarningCircleIcon weight="fill" />Only {p.stock} left</p>}
      <DeliveryCheck product={p} />
      {!blocked && <label className="field">Gift message, if you like<textarea rows={2} maxLength={200} value={message} onChange={e => setMessage(e.target.value)} /></label>}
      <div className="pp-buy">
        {!blocked && <div className="stepper"><button aria-label="One fewer" disabled={quantity < 2} onClick={() => setQuantity(q => q - 1)}><MinusIcon weight="bold" /></button><span aria-live="polite">{quantity}</span><button aria-label="One more" disabled={quantity >= Math.min(20, p.stock)} onClick={() => setQuantity(q => q + 1)}><PlusIcon weight="bold" /></button></div>}
        {customisable && <button className="btn btn-main" onClick={onCreate}><MagicWandIcon weight="fill" />Personalise</button>}
        <button className={'btn ' + (customisable ? 'btn-soft' : 'btn-main')} disabled={blocked} onClick={() => onAdd(message.trim(), quantity, top.current?.querySelector('.detail-pic')?.getBoundingClientRect())}>{p.isDemo ? 'Sample, not for sale' : p.stock < 1 ? 'Sold out' : `Add to bag, ${money(p.price * quantity)}`}</button></div>
      <div className="choices"><button className="btn btn-quiet" aria-pressed={saved} onClick={onSave}><HeartIcon weight={saved ? 'fill' : 'duotone'} />{saved ? 'Saved' : 'Save'}</button><button className="btn btn-quiet" onClick={() => void share()}><ShareNetworkIcon weight="duotone" />Share</button></div>
    </div>
    </div>
    <div className="pp-more">
      {(d.specs.length > 0 || facts.some(f => f[1]) || customisable) && <section><h3>Details</h3>{d.specs.length > 0 && <dl className="facts">{d.specs.map(s => <div key={s.name}><dt>{s.name}</dt><dd>{s.value}</dd></div>)}</dl>}
        {facts.map(([title, text]) => text && <details key={title}><summary>{title}</summary><p>{text}</p></details>)}
        {customisable && <details><summary>How personalising works</summary><p>Pick a frame, add your photos and words, and check the preview. We print exactly what you approve.</p></details>}
        {(business.careEmail || business.carePhone) && <details><summary>Ask us something</summary><p>{[business.careEmail, business.carePhone].filter(Boolean).join(', ')}</p></details>}</section>}
      <Reviews productId={p.id} token={token} isSample={p.isDemo} onSignIn={onSignIn} onChange={onReviewed} />
    </div>
    {similar.length > 0 && <section className="pp-similar"><h3>More like this</h3><div>{similar.map(s => <button key={s.id} onClick={() => onOpen(s)}><img src={s.image} alt="" loading="lazy" /><b>{s.name}</b><span>{money(s.price)}</span></button>)}</div></section>}
  </div></Dialog>
}
