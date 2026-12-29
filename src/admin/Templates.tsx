import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { CopyIcon, PlusIcon, TrashIcon, UploadSimpleIcon } from '@phosphor-icons/react'
import { api, artworkUrl, templateSlots, uploadPrivateImage, type ApiTemplate, type Slot, type SlotShape } from '../lib/api'
import type { Product } from '../data/products'
import { errorText } from '../lib/store'
import { Empty, useUi } from '../components/ui'
import { shapePath } from '../studio/render'

type Draft = { id: string; name: string; product_id: string; overlay_key: string; art: string; slots: Slot[]; width_mm: number; height_mm: number; published: boolean }
const starters = [['jharokha', 'Jharokha'], ['marigold', 'Marigold'], ['trio', 'Three photos'], ['hearts', 'Two hearts'], ['strip', 'Photo strip']] as const
const shapes: [SlotShape, string][] = [['rect', 'Square'], ['rounded', 'Rounded'], ['circle', 'Oval'], ['heart', 'Heart']]
const round = (n: number) => Math.round(n * 10) / 10
const snap = (n: number) => { const near = [0, 25, 50, 75, 100].find(g => Math.abs(g - n) < 1); return near ?? round(n) }

function SlotArt({ shape }: { shape: SlotShape }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => { const c = ref.current?.getContext('2d'); if (!c) return; c.clearRect(0, 0, 200, 200); shapePath(c, shape, 2, 2, 196, 196); c.fillStyle = '#C9155B44'; c.fill(); c.strokeStyle = '#C9155B'; c.lineWidth = 4; c.stroke() }, [shape])
  return <canvas ref={ref} width={200} height={200} />
}

export default function Templates({ products, token, onChange }: { products: Product[]; token: string; onChange: () => void }) {
  const { notify, confirm } = useUi()
  const [list, setList] = useState<ApiTemplate[]>([])
  const [arts, setArts] = useState<Record<string, string>>({})
  const [draft, setDraft] = useState<Draft | null>(null)
  const [at, setAt] = useState(0)
  const [busy, setBusy] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const editor = useRef<HTMLElement>(null)
  // With a long list of frames, bring the editor into view when one is picked.
  const [opened, setOpened] = useState(0)
  useEffect(() => { if (opened) editor.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }, [opened])
  const drag = useRef<{ x: number; y: number; slot: Slot; resize: boolean } | null>(null)

  useEffect(() => { api<ApiTemplate[]>('/api/v1/admin/design-templates', {}, token).then(setList).catch(e => notify(errorText(e, 'Frames could not be loaded.'))) }, [token, notify])
  useEffect(() => { list.forEach(t => { if (!arts[t.overlay_key]) artworkUrl(t, token).then(url => setArts(a => ({ ...a, [t.overlay_key]: url }))).catch(() => undefined) }) }, [list, token])
  const edit = (t: ApiTemplate, copy = false) => { setAt(0); setOpened(n => n + 1); setDraft({ id: copy ? '' : t.id, name: copy ? t.name + ' copy' : t.name, product_id: t.product_id ?? '', overlay_key: t.overlay_key, art: arts[t.overlay_key] ?? '', slots: templateSlots(t), width_mm: t.width_mm, height_mm: t.height_mm, published: copy ? false : t.published }) }
  const set = (patch: Partial<Draft>) => setDraft(d => d && { ...d, ...patch })
  const setSlot = (i: number, patch: Partial<Slot>) => setDraft(d => d && { ...d, slots: d.slots.map((s, n) => n === i ? { ...s, ...patch } : s) })
  const place = (i: number, s: Slot, dx: number, dy: number, resize: boolean) => setSlot(i, resize
    ? { width: Math.max(4, Math.min(100 - s.x, snap(s.x + s.width + dx) - s.x)), height: Math.max(4, Math.min(100 - s.y, snap(s.y + s.height + dy) - s.y)) }
    : { x: Math.max(0, Math.min(100 - s.width, snap(s.x + dx))), y: Math.max(0, Math.min(100 - s.height, snap(s.y + dy))) })
  const down = (e: PointerEvent<HTMLElement>, i: number, resize: boolean) => { e.stopPropagation(); setAt(i); drag.current = { x: e.clientX, y: e.clientY, slot: draft!.slots[i], resize }; stage.current?.setPointerCapture(e.pointerId) }
  const move = (e: PointerEvent) => { const d = drag.current, b = stage.current?.getBoundingClientRect(); if (d && b) place(at, d.slot, (e.clientX - d.x) / b.width * 100, (e.clientY - d.y) / b.height * 100, d.resize) }
  const keys = (e: KeyboardEvent, i: number) => { const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!v) return; e.preventDefault(); const s = draft!.slots[i]; setSlot(i, e.shiftKey ? { width: Math.max(4, Math.min(100 - s.x, s.width + v[0])), height: Math.max(4, Math.min(100 - s.y, s.height + v[1])) } : { x: Math.max(0, Math.min(100 - s.width, s.x + v[0])), y: Math.max(0, Math.min(100 - s.height, s.y + v[1])) }) }
  const upload = async (file?: File) => {
    if (!file) return
    if (file.type !== 'image/png') { notify('Frame artwork must be a transparent PNG.'); return }
    if (file.size > 8 * 1024 * 1024) { notify('Frame artwork must be 8 MB or smaller.'); return }
    try { setBusy(true); const overlay_key = await uploadPrivateImage(file, token); set({ overlay_key, art: URL.createObjectURL(file) }) } catch (e) { notify(errorText(e, 'The artwork was not uploaded.')) } finally { setBusy(false) }
  }
  const save = async () => {
    if (!draft || busy) return
    if (draft.name.trim().length < 2) { notify('Give this frame a name.'); return }
    if (!draft.overlay_key) { notify('Pick or upload the frame artwork first.'); return }
    if (draft.published && !await confirm({ title: `Publish ${draft.name}?`, detail: 'Shoppers can use it straight away.', action: 'Publish' })) return
    try {
      setBusy(true)
      const { id, art, slots, ...rest } = draft, { shape: _, ...slot } = slots[0]
      const saved = await api<ApiTemplate>('/api/v1/admin/design-templates' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body: JSON.stringify({ ...rest, name: rest.name.trim(), product_id: rest.product_id || null, slot, slots }) }, token)
      setArts(a => ({ ...a, [saved.overlay_key]: art })); setList(l => [saved, ...l.filter(t => t.id !== saved.id)]); set({ id: saved.id }); onChange(); notify(saved.published ? 'Published' : 'Saved as a draft')
    } catch (e) { notify(errorText(e, 'The frame was not saved.')) } finally { setBusy(false) }
  }
  const remove = async (t: ApiTemplate) => {
    if (!await confirm({ title: `Delete ${t.name}?`, detail: 'Orders already placed keep their print files.', action: 'Delete', danger: true })) return
    try { await api('/api/v1/admin/design-templates/' + t.id, { method: 'DELETE' }, token); setList(l => l.filter(x => x.id !== t.id)); if (draft?.id === t.id) setDraft(null); onChange() } catch (e) { notify(errorText(e, 'The frame was not deleted.')) }
  }
  const start = () => { setAt(0); setOpened(n => n + 1); setDraft({ id: '', name: '', product_id: '', overlay_key: '', art: '', slots: [{ x: 20, y: 20, width: 60, height: 60, shape: 'rect' }], width_mm: 200, height_mm: 200, published: false }) }
  const slot = draft?.slots[at]
  return <><div className="admin-head"><h1>Frames</h1><button className="btn btn-main" onClick={start}><PlusIcon weight="bold" />New frame</button></div>
    <div className="frames"><ul className="rows frames-list">{list.map(t => <li key={t.id} className={draft?.id === t.id ? 'is-on' : ''}><button className="frames-open" onClick={() => edit(t)}>{arts[t.overlay_key] ? <img src={arts[t.overlay_key]} alt="" /> : <span className="img-wait" />}<span className="rows-name"><b>{t.name}</b><small>{t.published ? 'Published' : 'Draft'}, {t.width_mm} × {t.height_mm} mm</small></span></button><button className="icon-btn" aria-label={'Copy ' + t.name} onClick={() => edit(t, true)}><CopyIcon weight="duotone" /></button><button className="icon-btn" aria-label={'Delete ' + t.name} onClick={() => void remove(t)}><TrashIcon weight="duotone" /></button></li>)}{!list.length && <li>No frames yet</li>}</ul>
      {!draft ? <Empty art="jharokha" title="Pick a frame to edit"><p>Or make a new one. Drag the pink windows to where the photos go.</p></Empty> : <section ref={editor} className="card frame-edit">
        <div className="frame-stage"><div ref={stage} className="frame-canvas" style={{ aspectRatio: `${draft.width_mm} / ${draft.height_mm}` }} onPointerMove={move} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
          {draft.art && <img src={draft.art} alt="" draggable={false} />}
          {draft.slots.map((s, i) => <div key={i} role="button" tabIndex={0} aria-label={`Photo window ${i + 1}. Arrow keys move it, Shift with arrows resizes it.`} aria-pressed={i === at} className="slot" style={{ left: s.x + '%', top: s.y + '%', width: s.width + '%', height: s.height + '%' }} onPointerDown={e => down(e, i, false)} onFocus={() => setAt(i)} onKeyDown={e => keys(e, i)}><SlotArt shape={s.shape} /><b>{i + 1}</b><span className="slot-grip" onPointerDown={e => down(e, i, true)} /></div>)}</div>
          <div className="choices"><button className="btn btn-soft" disabled={draft.slots.length >= 9} onClick={() => { set({ slots: [...draft.slots, { x: 35, y: 35, width: 30, height: 30, shape: 'rect' }] }); setAt(draft.slots.length) }}><PlusIcon weight="bold" />Photo window</button><button className="btn btn-quiet" disabled={draft.slots.length < 2} onClick={() => { set({ slots: draft.slots.filter((_, i) => i !== at) }); setAt(0) }}><TrashIcon weight="duotone" />Remove window {at + 1}</button></div></div>
        <div className="stack"><label className="field">Name<input maxLength={180} value={draft.name} onChange={e => set({ name: e.target.value })} /></label>
          <fieldset className="choices"><legend>Artwork</legend>{starters.map(([id, label]) => <button key={id} className="starter" aria-label={label} aria-pressed={draft.overlay_key === `demo/templates/${id}.svg`} onClick={() => set({ overlay_key: `demo/templates/${id}.svg`, art: `/demo/templates/${id}.svg` })}><img src={`/demo/templates/${id}.svg`} alt="" /></button>)}
            <label className="btn btn-soft"><UploadSimpleIcon weight="bold" />{busy ? 'Uploading' : 'Upload PNG'}<input type="file" hidden accept="image/png" onChange={e => { void upload(e.target.files?.[0]); e.target.value = '' }} /></label></fieldset>
          {slot && <fieldset className="choices"><legend>Shape of window {at + 1}</legend>{shapes.map(([id, label]) => <button key={id} className="chip" aria-pressed={slot.shape === id} onClick={() => setSlot(at, { shape: id })}>{label}</button>)}</fieldset>}
          <div className="form-grid"><label className="field">Print width, mm<input type="number" min={30} max={400} value={draft.width_mm} onChange={e => set({ width_mm: Number(e.target.value) })} onBlur={() => set({ width_mm: Math.max(30, Math.min(400, Math.round(draft.width_mm))) })} /></label><label className="field">Print height, mm<input type="number" min={30} max={400} value={draft.height_mm} onChange={e => set({ height_mm: Number(e.target.value) })} onBlur={() => set({ height_mm: Math.max(30, Math.min(400, Math.round(draft.height_mm))) })} /></label></div>
          <label className="field">Use it for<select value={draft.product_id} onChange={e => set({ product_id: e.target.value })}><option value="">Every photo frame</option>{products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="check"><input type="checkbox" checked={draft.published} onChange={e => set({ published: e.target.checked })} />Show it in the design studio</label>
          <button className="btn btn-main" disabled={busy} onClick={() => void save()}>{draft.published ? 'Publish frame' : 'Save draft'}</button></div></section>}</div></>
}
