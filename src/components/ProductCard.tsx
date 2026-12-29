import { useRef, type PointerEvent } from 'react'
import { HeartIcon, PlusIcon, StarIcon, MagicWandIcon } from '@phosphor-icons/react'
import type { Product } from '../data/products'
import { burst, isLite } from '../lib/motion'
import { money } from '../lib/store'

type Props = { product: Product; saved: boolean; customisable: boolean; onOpen: () => void; onSave: () => void; onAdd: (from?: DOMRect) => void; onCreate: () => void }

export const Price = ({ product }: { product: Product }) => <span className="price"><b>{money(product.price)}</b>{product.oldPrice && <del>{money(product.oldPrice)}</del>}</span>

export default function ProductCard({ product: p, saved, customisable, onOpen, onSave, onAdd, onCreate }: Props) {
  const card = useRef<HTMLElement>(null)
  const tilt = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || isLite() || !card.current) return
    const box = card.current.getBoundingClientRect()
    card.current.style.setProperty('--rx', `${((e.clientY - box.top) / box.height - .5) * -9}deg`)
    card.current.style.setProperty('--ry', `${((e.clientX - box.left) / box.width - .5) * 11}deg`)
  }
  const flat = () => { card.current?.style.removeProperty('--rx'); card.current?.style.removeProperty('--ry') }
  return <article ref={card} className="product" data-gift={p.id} onPointerMove={tilt} onPointerLeave={flat}>
    <button className="product-pic" onClick={onOpen} aria-label={'View ' + p.name}><img src={p.image} alt="" loading="lazy" decoding="async" width="400" height="480" /></button>
    <span className="product-tags">{p.isDemo && <span className="tag tag-sample">Sample</span>}{p.tag && <span className="tag">{p.tag}</span>}</span>
    <button className="icon-btn save-btn" aria-label={(saved ? 'Remove from saved: ' : 'Save ') + p.name} aria-pressed={saved} onClick={e => { if (!saved) { const b = e.currentTarget.getBoundingClientRect(); burst(b.left + b.width / 2, b.top + b.height / 2, 8, 60) } onSave() }}><HeartIcon weight={saved ? 'fill' : 'duotone'} /></button>
    <div className="product-info"><h3><button onClick={onOpen}>{p.name}</button></h3>
      <div className="product-line"><Price product={p} />{p.reviewCount > 0 && <span className="rating" aria-label={`${p.reviewAverage} out of 5 from ${p.reviewCount} reviews`}><StarIcon weight="fill" />{p.reviewAverage!.toFixed(1)} ({p.reviewCount})</span>}</div>
      {customisable ? <button className="btn btn-soft" onClick={onCreate}><MagicWandIcon weight="duotone" />Personalise</button>
        : <button className="btn btn-soft" disabled={p.isDemo || p.stock < 1} onClick={() => onAdd(card.current?.querySelector('img')?.getBoundingClientRect())}>{p.isDemo ? 'Sample only' : p.stock < 1 ? 'Sold out' : <><PlusIcon weight="bold" />Add to bag</>}</button>}
    </div>
  </article>
}
