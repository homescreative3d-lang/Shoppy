import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CaretLeftIcon, CaretRightIcon, CheckCircleIcon, CircleDashedIcon, CropIcon, PlusIcon, SparkleIcon, TrashIcon, UploadSimpleIcon, XIcon } from '@phosphor-icons/react'
import { uploadProductImage, type Picture, type ProductDetails } from '../lib/api'
import type { Product } from '../data/products'
import { errorText } from '../lib/store'
import { Dialog, useUi } from '../components/ui'
import ProductCard from '../components/ProductCard'
import ModelView from '../product/ModelView'
import { improve, openPhoto, pictureFile, type Recipe } from '../product/enhance'
import { shrinkPhoto } from '../studio/render'
import PictureTool from './PictureTool'

type Section = 'basics' | 'pictures' | 'details' | 'delivery'
const views: [string, number | null][] = [['Front', 0], ['Front right', 45], ['Right side', 90], ['Back right', 135], ['Back', 180], ['Back left', 225], ['Left side', 270], ['Front left', 315], ['Top', null], ['Inside', null], ['Close-up', null], ['In use', null], ['Size', null]]
const shapes: [Product['modelShape'], string, string][] = [['none', 'Off', ''], ['panel', 'Flat', 'Frames, prints, cards'], ['box', 'Box', 'Hampers, gift boxes'], ['cushion', 'Cushion', 'Pillows, soft toys'], ['relief', 'Rounded', 'Mugs, idols, anything else']]

/** Type and press Enter to add; used for tags and highlights. */
function ListInput({ label, hint, items, max, long, onChange }: { label: string; hint: string; items: string[]; max: number; long?: boolean; onChange: (items: string[]) => void }) {
  const [text, setText] = useState('')
  const add = () => { const v = text.trim(); if (v && !items.includes(v) && items.length < max) onChange([...items, v]); setText('') }
  return <div className="field wide"><span>{label}</span>{items.length > 0 && <ul className={long ? 'list-long' : 'list-chips'}>{items.map(i => <li key={i}>{i}<button type="button" aria-label={'Remove ' + i} onClick={() => onChange(items.filter(x => x !== i))}><XIcon weight="bold" /></button></li>)}</ul>}
    <div className="add-row"><input aria-label={label} placeholder={hint} maxLength={long ? 160 : 40} disabled={items.length >= max} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }} onBlur={add} /><button type="button" className="btn btn-quiet" onClick={add}>Add</button></div></div>
}

export default function ProductEditor({ product, categories, token, busy, onSave, onClose }: { product: Product; categories: string[]; token: string; busy: boolean; onSave: (p: Product) => Promise<boolean>; onClose: () => void }) {
  const { notify, confirm } = useUi()
  const [draft, setDraft] = useState<Product>(() => ({ ...product, gallery: product.gallery.length ? product.gallery : product.image ? [{ url: product.image, label: 'Front', angle: null }] : [] }))
  const [section, setSection] = useState<Section>('basics')
  const [queue, setQueue] = useState<File[]>([])
  const [uploading, setUploading] = useState(false)
  const [link, setLink] = useState('')
  const [dirty, setDirty] = useState(false)
  const originals = useRef(new Map<string, File>())
  const live = useRef(draft); live.current = draft
  const set = (patch: Partial<Product>) => { setDirty(true); setDraft(d => ({ ...d, ...patch })) }
  const setDetails = (patch: Partial<ProductDetails>) => set({ details: { ...draft.details, ...patch } })
  const setGallery = (change: (g: Picture[]) => Picture[]) => { setDirty(true); setDraft(d => { const gallery = change(d.gallery); return { ...d, gallery, image: gallery[0]?.url ?? '' } }) }
  const move = (i: number, by: number) => setGallery(g => { const next = [...g]; [next[i], next[i + by]] = [next[i + by], next[i]]; return next })

  const choose = (files: FileList | null) => {
    const good = [...files ?? []].filter(f => ['image/jpeg', 'image/png', 'image/webp'].includes(f.type) && f.size <= 15 * 1024 * 1024)
    if (good.length < (files?.length ?? 0)) notify('Some files were skipped. Use JPG, PNG or WebP up to 15 MB.')
    setQueue(q => [...q, ...good.slice(0, 36 - live.current.gallery.length - q.length)])
  }
  const upload = async (file: File, original: File, label?: string) => {
    const url = await uploadProductImage(file, token); originals.current.set(url, original)
    setGallery(g => { const used = new Set(g.map(p => p.label)), next = label ? [label, null] as const : views.find(([n]) => !used.has(n)) ?? ['', null] as const; return [...g, { url, label: label ?? (g.length ? '' : next[0]), angle: null }] })
  }
  const use = async (file: File, all: Recipe | null) => {
    const list = queue
    try {
      setUploading(true); await upload(file, list[0]); setQueue(q => q.slice(1))
      if (all) for (const next of list.slice(1)) { const photo = await openPhoto(next); await upload(await pictureFile(improve(photo, { ...all, backdrop: photo.report.plain ? all.backdrop : 'keep' })), next); setQueue(q => q.slice(1)) }
    } catch (e) { notify(errorText(e, 'The picture was not uploaded.')) } finally { setUploading(false) }
  }
  const closeUp = async (p: Picture) => {
    const file = originals.current.get(p.url); if (!file) return
    try {
      setUploading(true)
      const { canvas } = await shrinkPhoto(file, 3000), part = document.createElement('canvas'), w = Math.min(canvas.width * .5, canvas.height * .5 * 5 / 6), h = w * 6 / 5
      part.width = w; part.height = h; part.getContext('2d')!.drawImage(canvas, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h, 0, 0, w, h)
      const photo = await openPhoto(await pictureFile(part)); await upload(await pictureFile(improve(photo, { light: true, sharp: 45, backdrop: 'keep' })), file, 'Close-up')
    } catch (e) { notify(errorText(e, 'The close-up was not made.')) } finally { setUploading(false) }
  }
  const d = draft.details
  const writeDraft = () => {
    const size = d.specs.find(s => /size/i.test(s.name))?.value, material = d.specs.find(s => /material/i.test(s.name))?.value, lower = (s: string) => /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s
    const text = [`${draft.name.trim()}${material ? `, made in ${lower(material)}` : ''}${size ? `, ${size}` : ''}.`, d.highlights.length ? d.highlights.map(h => h.replace(/\.$/, '')).join('. ') + '.' : '', d.tags.length ? `A good pick for ${d.tags.map(lower).join(', ')}.` : '', d.in_box ? `In the box: ${lower(d.in_box).replace(/\.$/, '')}.` : ''].filter(Boolean).join(' ')
    set({ description: text }); setSection('basics')
  }
  const checks: [string, boolean, Section][] = [
    ['Name and category', draft.name.trim().length > 1 && draft.category.trim().length > 1, 'basics'], ['Description of 80 letters or more', draft.description.trim().length >= 80, 'basics'], ['Price and stock', draft.price > 0 && draft.stock > 0, 'basics'],
    ['3 or more pictures', draft.gallery.length >= 3, 'pictures'], ['Every picture says what it shows', draft.gallery.length > 0 && draft.gallery.every(p => p.label || p.angle != null), 'pictures'], ['3D view', draft.modelShape !== 'none', 'pictures'],
    ['3 highlights', d.highlights.length >= 3, 'details'], ['Size', d.specs.some(s => /size|dimension/i.test(s.name) && s.value), 'details'], ['What’s in the box', !!d.in_box.trim(), 'details'],
    ['Making and delivery time', d.making_days != null && d.delivery_days_min != null && d.delivery_days_max != null, 'delivery'], ['Return rules', !!d.returns.trim(), 'delivery']]
  const done = checks.filter(c => c[1]).length
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (busy || uploading) return
    const stop = (text: string, at: Section) => { notify(text); setSection(at) }
    if (draft.name.trim().length < 2 || draft.category.trim().length < 2) return stop('Add a name and a category.', 'basics')
    if (!(draft.price > 0)) return stop('Add a price.', 'basics')
    if (draft.oldPrice && draft.oldPrice <= draft.price) return stop('The old price must be higher than the price.', 'basics')
    if (!draft.gallery.length) return stop('Add at least one picture.', 'pictures')
    if ((d.delivery_days_min == null) !== (d.delivery_days_max == null) || (d.delivery_days_min ?? 0) > (d.delivery_days_max ?? 0)) return stop('Check the shortest and longest delivery time.', 'delivery')
    if (await onSave({ ...draft, image: draft.gallery[0].url, details: { ...d, specs: d.specs.filter(s => s.name.trim() && s.value.trim()) } })) onClose()
  }
  const close = async () => { if (!dirty || await confirm({ title: 'Leave without saving?', detail: 'Your changes to this product will be lost.', action: 'Leave', danger: true })) onClose() }
  const number = (v: string) => v === '' ? null : Math.max(0, Math.min(60, Math.round(Number(v))))
  const tab = (id: Section, label: ReactNode) => <button type="button" role="tab" aria-selected={section === id} onClick={() => setSection(id)}>{label}{checks.some(c => c[2] === id && !c[1]) && <i aria-label="Something to add" />}</button>
  const shot = draft.gallery[0]

  return <Dialog label="Product" variant="product" onClose={() => void close()}><h2>{draft.id ? 'Edit product' : 'Add a product'}</h2>
    <div className="editor"><form onSubmit={e => void submit(e)}><div className="editor-tabs" role="tablist">{tab('basics', 'Basics')}{tab('pictures', 'Pictures')}{tab('details', 'Details')}{tab('delivery', 'Delivery')}</div>
      {section === 'basics' && <div className="form-grid">
        <label className="field wide">Name<input maxLength={180} value={draft.name} onChange={e => set({ name: e.target.value })} /></label>
        <label className="field wide">Description<textarea rows={5} maxLength={5000} value={draft.description} onChange={e => set({ description: e.target.value })} /><small>Say who it’s for, what it feels like and what makes it special.</small></label>
        <div className="wide"><button type="button" className="btn btn-soft" disabled={!draft.name.trim() || (!d.highlights.length && !d.specs.length)} onClick={writeDraft}><SparkleIcon weight="duotone" />Write a first draft from the details</button></div>
        <label className="field">Category<input list="cats" value={draft.category} onChange={e => set({ category: e.target.value })} /><datalist id="cats">{categories.map(c => <option key={c} value={c} />)}</datalist></label>
        <label className="field">Label on the picture<input maxLength={80} placeholder="New" value={draft.tag ?? ''} onChange={e => set({ tag: e.target.value })} /></label>
        <label className="field">Price ₹<input type="number" min={1} step="0.01" value={draft.price || ''} onChange={e => set({ price: Number(e.target.value) })} /></label>
        <label className="field">Old price ₹<input type="number" min={1} step="0.01" value={draft.oldPrice ?? ''} onChange={e => set({ oldPrice: e.target.value ? Number(e.target.value) : undefined })} /></label>
        <label className="field">In stock<input type="number" min={0} max={100000} value={draft.stock} onChange={e => set({ stock: Math.max(0, Math.round(Number(e.target.value))) })} /></label>
        <label className="check wide"><input type="checkbox" checked={draft.isDemo} onChange={e => set({ isDemo: e.target.checked })} />Sample product: show it, but don’t let anyone order it</label></div>}
      {section === 'pictures' && <div className="stack">
        <label className="dropzone" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files) }}><UploadSimpleIcon weight="duotone" /><b>{uploading ? 'Uploading' : 'Add photos'}</b><small>Phone photos are fine. We tidy up the light, sharpness and background for you.</small><input type="file" hidden multiple accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={e => { choose(e.target.files); e.target.value = '' }} /></label>
        <ul className="gallery-edit">{draft.gallery.map((p, i) => <li key={p.url}><img src={p.url} alt="" /><div>{i === 0 && <b>Main picture</b>}
          <select aria-label={'What picture ' + (i + 1) + ' shows'} value={p.label} onChange={e => { const v = views.find(x => x[0] === e.target.value); setGallery(g => g.map((x, n) => n === i ? { ...x, label: e.target.value, angle: v?.[1] ?? null } : x)) }}><option value="">What does it show?</option>{!views.some(v => v[0] === p.label) && p.label && <option>{p.label}</option>}{views.map(([v]) => <option key={v}>{v}</option>)}</select></div>
          <span><button type="button" className="icon-btn" aria-label="Move earlier" disabled={i === 0} onClick={() => move(i, -1)}><CaretLeftIcon weight="bold" /></button><button type="button" className="icon-btn" aria-label="Move later" disabled={i === draft.gallery.length - 1} onClick={() => move(i, 1)}><CaretRightIcon weight="bold" /></button>
            {originals.current.has(p.url) && <button type="button" className="icon-btn" aria-label="Make a close-up from this photo" title="Make a close-up" disabled={uploading} onClick={() => void closeUp(p)}><CropIcon weight="duotone" /></button>}<button type="button" className="icon-btn" aria-label="Remove picture" onClick={() => setGallery(g => g.filter((_, n) => n !== i))}><TrashIcon weight="duotone" /></button></span></li>)}</ul>
        <p className="hint">Mark 3 or more of the front, side and back views to give shoppers a “Turn it round” view.</p>
        <div className="add-row"><input type="url" aria-label="Picture address" placeholder="Or paste a picture address, https://" value={link} onChange={e => setLink(e.target.value)} /><button type="button" className="btn btn-quiet" onClick={() => { if (/^https?:\/\/.+/.test(link.trim())) { setGallery(g => [...g, { url: link.trim(), label: '', angle: null }]); setLink('') } else notify('Paste a full address starting with https://') }}>Add</button></div>
        <fieldset className="choices"><legend>3D view from the main picture</legend>{shapes.map(([id, label, hint]) => <button type="button" key={id} className="chip" title={hint} aria-pressed={draft.modelShape === id} onClick={() => set({ modelShape: id })}>{label}</button>)}</fieldset>
        {draft.modelShape !== 'none' && <p className="hint">{shapes.find(s => s[0] === draft.modelShape)![2]}</p>}
        {draft.modelShape !== 'none' && shot && <ModelView image={shot.url} shape={draft.modelShape} name={draft.name || 'product'} />}</div>}
      {section === 'details' && <div className="form-grid">
        <ListInput label="Highlights" hint="Printed on thick matte paper" long max={8} items={d.highlights} onChange={highlights => setDetails({ highlights })} />
        <div className="field wide"><span>Size, material and other facts</span>{d.specs.map((s, i) => <div className="add-row" key={i}><input aria-label="Fact" placeholder="Size" list="facts" maxLength={160} value={s.name} onChange={e => setDetails({ specs: d.specs.map((x, n) => n === i ? { ...x, name: e.target.value } : x) })} /><input aria-label={'Value for ' + (s.name || 'fact')} placeholder="20 × 25 cm" maxLength={160} value={s.value} onChange={e => setDetails({ specs: d.specs.map((x, n) => n === i ? { ...x, value: e.target.value } : x) })} /><button type="button" className="icon-btn" aria-label="Remove fact" onClick={() => setDetails({ specs: d.specs.filter((_, n) => n !== i) })}><XIcon weight="bold" /></button></div>)}
          <datalist id="facts">{['Size', 'Material', 'Weight', 'Colour', 'Finish', 'Made in', 'Country of origin', 'Manufacturer'].map(f => <option key={f} value={f} />)}</datalist><div><button type="button" className="btn btn-soft" disabled={d.specs.length >= 20} onClick={() => setDetails({ specs: [...d.specs, { name: d.specs.length ? '' : 'Size', value: '' }] })}><PlusIcon weight="bold" />Add a fact</button></div></div>
        <ListInput label="Occasion and search tags" hint="Birthday" max={12} items={d.tags} onChange={tags => setDetails({ tags })} />
        <label className="field wide">What’s in the box<textarea rows={2} maxLength={1000} value={d.in_box} onChange={e => setDetails({ in_box: e.target.value })} /></label>
        <label className="field wide">Care<textarea rows={2} maxLength={1000} value={d.care} onChange={e => setDetails({ care: e.target.value })} /></label></div>}
      {section === 'delivery' && <div className="form-grid">
        <label className="field wide">Days to make it<input type="number" min={0} max={60} value={d.making_days ?? ''} onChange={e => setDetails({ making_days: number(e.target.value) })} /></label>
        <label className="field">Shortest delivery, days<input type="number" min={0} max={60} value={d.delivery_days_min ?? ''} onChange={e => setDetails({ delivery_days_min: number(e.target.value) })} /></label>
        <label className="field">Longest delivery, days<input type="number" min={0} max={60} value={d.delivery_days_max ?? ''} onChange={e => setDetails({ delivery_days_max: number(e.target.value) })} /></label>
        <p className="hint wide">Shoppers see an arrival date worked out from these. Only promise what your courier can do.</p>
        <label className="field wide">Return rules for this product<textarea rows={3} maxLength={1000} placeholder="For example, whether personalised items can be returned" value={d.returns} onChange={e => setDetails({ returns: e.target.value })} /></label></div>}
      <div className="editor-foot"><button className="btn btn-main" disabled={busy || uploading}>{busy ? 'Saving' : uploading ? 'Uploading pictures' : 'Save product'}</button></div></form>
      <aside><section className="ready"><h3>Ready to sell: {done} of {checks.length}</h3><i><b style={{ width: done / checks.length * 100 + '%' }} /></i><ul>{checks.map(([label, ok, at]) => <li key={label} className={ok ? 'is-ok' : ''}><button type="button" onClick={() => setSection(at)}>{ok ? <CheckCircleIcon weight="fill" aria-label="Done" /> : <CircleDashedIcon weight="bold" aria-label="To do" />}{label}</button></li>)}</ul></section>
        <div className="edit-preview" inert><p className="hint">In the shop</p><ProductCard product={{ ...draft, name: draft.name || 'Product name', image: shot?.url ?? '/real/gift.webp' }} saved={false} customisable={false} onOpen={() => undefined} onSave={() => undefined} onAdd={() => undefined} onCreate={() => undefined} /></div></aside></div>
    {queue[0] && <PictureTool file={queue[0]} more={queue.length - 1} busy={uploading} onUse={(f, all) => void use(f, all)} onSkip={() => setQueue(q => q.slice(1))} />}
  </Dialog>
}
