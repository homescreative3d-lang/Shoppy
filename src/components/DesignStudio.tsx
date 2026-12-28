import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Check, ImagePlus, Layers3, Plus, Save, SlidersHorizontal, Sparkles, Trash2, Upload, X } from 'lucide-react'
import { api, privateImageUrl, uploadPrivateImage } from '../lib/api'

type Slot = { x: number; y: number; width: number; height: number }
type DesignTemplate = { id: string; name: string; productId: string; overlay: string; overlayKey?: string; slot: Slot; widthMm: number; heightMm: number; published: boolean; updatedAt: string }
export type DesignResult = { templateName: string; photoName: string; photoDataUrl: string; previewDataUrl: string; message: string; templateId: string; sourcePhotoKey: string; printArtworkKey: string; previewKey: string }
type Props = { mode: 'admin' | 'customer'; onClose?: () => void; onAddToCart?: (result: DesignResult) => void; productId?: string; productName?: string }

const readFile = (file: File) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('Could not read this file')); reader.readAsDataURL(file) })

export default function DesignStudio({ mode, onClose, onAddToCart, productId, productName }: Props) {
  const [templates, setTemplates] = useState<DesignTemplate[]>([])
  const [activeId, setActiveId] = useState(templates[0]?.id ?? '')
  const [draft, setDraft] = useState<DesignTemplate | null>(null)
  const [photo, setPhoto] = useState('')
  const [photoName, setPhotoName] = useState('')
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [zoom, setZoom] = useState(1)
  const [offsetX, setOffsetX] = useState(0)
  const [offsetY, setOffsetY] = useState(0)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const published = useMemo(() => templates.filter(t => t.published && (!productId || !t.productId || t.productId === productId)), [templates, productId])
  const [customerTemplateId, setCustomerTemplateId] = useState('')
  const [busy, setBusy] = useState(false)
  const token = localStorage.getItem('shoppy-auth-token') ?? ''

  useEffect(() => {
    let active = true
    const loadTemplates = async () => {
      try {
        const rows = await api<Array<{ id: string; name: string; product_id: string | null; overlay_key: string; slot: Slot; width_mm: number; height_mm: number; published: boolean }>>(mode === 'admin' ? '/api/v1/admin/design-templates' : '/api/v1/design-templates' + (productId ? '?product_id=' + encodeURIComponent(productId) : ''), {}, token || undefined)
        const mapped = await Promise.all(rows.map(async row => ({ id: row.id, name: row.name, productId: row.product_id ?? '', overlayKey: row.overlay_key, overlay: token ? await privateImageUrl(row.overlay_key, token) : '', slot: row.slot, widthMm: row.width_mm, heightMm: row.height_mm, published: row.published, updatedAt: new Date().toISOString() })))
        if (active) { setTemplates(mapped); setActiveId(current => current || mapped[0]?.id || ''); setCustomerTemplateId(current => current || mapped.find(x => x.published)?.id || '') }
      } catch (e) { if (active) setError(e instanceof Error ? e.message : 'Could not load saved designs.') }
    }
    void loadTemplates()
    return () => { active = false }
  }, [mode, productId, token])
  useEffect(() => { if (!customerTemplateId && published[0]) setCustomerTemplateId(published[0].id) }, [customerTemplateId, published])
  const updateDraft = (patch: Partial<DesignTemplate>) => setDraft(d => d ? { ...d, ...patch, updatedAt: new Date().toISOString() } : d)
  const updateSlot = (patch: Partial<Slot>) => setDraft(d => d ? { ...d, slot: { ...d.slot, ...patch } } : d)
  const newDesign = () => {
    const item: DesignTemplate = { id: '', name: 'New photo frame design', productId: productId ?? 'p1', overlay: '', slot: { x: 10, y: 10, width: 80, height: 80 }, widthMm: 200, heightMm: 200, published: false, updatedAt: new Date().toISOString() }
    setTemplates(list => [...list, item]); setActiveId(item.id); setDraft(item); setError('')
  }
  const editDesign = (item: DesignTemplate) => { setActiveId(item.id); setDraft({ ...item }); setError('') }
  const uploadOverlay = async (file?: File) => {
    if (!file) return
    if (file.type !== 'image/png' || !file.name.toLowerCase().endsWith('.png')) { setError('Please upload a transparent PNG frame artwork.'); return }
    if (file.size > 8 * 1024 * 1024) { setError('Frame artwork must be 8 MB or smaller.'); return }
    if (!token) { setError('Sign in as an administrator before uploading frame artwork.'); return }
    try { setBusy(true); const [overlay, overlayKey] = await Promise.all([readFile(file), uploadPrivateImage(file, token)]); updateDraft({ overlay, overlayKey }); setError('') } catch (e) { setError(e instanceof Error ? e.message : 'Could not upload the artwork.') } finally { setBusy(false) }
  }
  const saveDesign = async () => {
    if (!draft?.name.trim()) { setError('Give this design a name before saving.'); return }
    if (!draft.overlayKey) { setError('Upload a transparent PNG frame artwork first.'); return }
    if (!token) { setError('Administrator sign-in is required to save templates.'); return }
    if (draft.slot.x + draft.slot.width > 100 || draft.slot.y + draft.slot.height > 100 || draft.slot.width <= 0 || draft.slot.height <= 0 || draft.widthMm < 30 || draft.widthMm > 400 || draft.heightMm < 30 || draft.heightMm > 400) { setError('Check photo-window position and print dimensions (30–400 mm).'); return }
    if (!window.confirm(`Confirm ${draft.id ? 'updating' : 'creating'} “${draft.name.trim()}” ${draft.published ? 'and publishing it' : 'as a draft'}?`)) return
    try {
      setBusy(true)
      const payload = { name: draft.name.trim(), product_id: draft.productId || null, overlay_key: draft.overlayKey, slot: draft.slot, width_mm: draft.widthMm, height_mm: draft.heightMm, published: draft.published }
      const saved = await api<{ id: string; name: string; product_id: string | null; overlay_key: string; slot: Slot; width_mm: number; height_mm: number; published: boolean }>(draft.id ? '/api/v1/admin/design-templates/' + draft.id : '/api/v1/admin/design-templates', { method: draft.id ? 'PUT' : 'POST', body: JSON.stringify(payload) }, token)
      const next = { ...draft, id: saved.id, overlayKey: saved.overlay_key, productId: saved.product_id ?? '', slot: saved.slot, widthMm: saved.width_mm, heightMm: saved.height_mm, published: saved.published }
      setDraft(next); setActiveId(next.id); setTemplates(list => [...list.filter(t => t.id !== next.id), next]); setSaved(true); setError(''); window.setTimeout(() => setSaved(false), 1800)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save template.') } finally { setBusy(false) }
  }
    const removeDesign = (id: string) => {
    if (!window.confirm('Delete this design template? Existing orders are not changed.')) return
    if (!token) { setError('Administrator sign-in is required.'); return }
    void api('/api/v1/admin/design-templates/' + id, { method: 'DELETE' }, token).then(() => { setTemplates(list => list.filter(t => t.id !== id)); if (activeId === id) { setDraft(null); setActiveId('') } }).catch(e => setError(e instanceof Error ? e.message : 'Could not delete template.'))
  }
  const selectPhoto = async (file?: File) => {
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setError('Choose an image file.'); return }
    if (file.size > 15 * 1024 * 1024) { setError('Customer photos must be 15 MB or smaller.'); return }
    if (!token) { setError('Sign in or create a customer account before uploading a personal photo.'); return }
    try { setPhoto(await readFile(file)); setPhotoFile(file); setPhotoName(file.name); setZoom(1); setOffsetX(0); setOffsetY(0); setError('') } catch { setError('Could not read the selected photo.') }
  }
  const exportPreview = async () => {
    const template = published.find(t => t.id === customerTemplateId) ?? published[0]
    if (!template || !photo || !photoFile) { setError('Choose a design and upload your photo first.'); return }
    const image = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src })
    try {
      setBusy(true)
      const [photoImg, overlayImg] = await Promise.all([image(photo), image(template.overlay)])
      const width = Math.round(template.widthMm / 25.4 * 300), height = Math.round(template.heightMm / 25.4 * 300)
      const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height
      const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas unavailable')
      const slot = template.slot, sx = width * slot.x / 100, sy = height * slot.y / 100, sw = width * slot.width / 100, sh = height * slot.height / 100
      const scale = Math.max(sw / photoImg.width, sh / photoImg.height) * zoom
      const dw = photoImg.width * scale, dh = photoImg.height * scale
      const dx = sx + (sw - dw) / 2 + offsetX * sw / 100, dy = sy + (sh - dh) / 2 + offsetY * sh / 100
      ctx.save(); ctx.beginPath(); ctx.rect(sx, sy, sw, sh); ctx.clip(); ctx.drawImage(photoImg, dx, dy, dw, dh); ctx.restore()
      ctx.drawImage(overlayImg, 0, 0, width, height)
      if (message.trim()) { ctx.fillStyle = '#563346'; ctx.textAlign = 'center'; ctx.font = 'bold ' + Math.round(width * .035) + 'px sans-serif'; ctx.fillText(message.slice(0, 48), width / 2, height * .96) }
      const printBlob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not prepare print artwork')), 'image/png'))
      const previewBlob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not prepare preview')), 'image/jpeg', .82))
      const [sourcePhotoKey, printArtworkKey, previewKey] = await Promise.all([
        uploadPrivateImage(photoFile, token),
        uploadPrivateImage(new File([printBlob], 'print-artwork.png', { type: 'image/png' }), token),
        uploadPrivateImage(new File([previewBlob], 'preview.jpg', { type: 'image/jpeg' }), token),
      ])
      const makeThumb = (source: HTMLCanvasElement) => { const thumb = document.createElement('canvas'); const factor = Math.min(1, 850 / Math.max(source.width, source.height)); thumb.width = Math.round(source.width * factor); thumb.height = Math.round(source.height * factor); const c = thumb.getContext('2d'); if (!c) throw new Error('Preview unavailable'); c.drawImage(source, 0, 0, thumb.width, thumb.height); return thumb.toDataURL('image/jpeg', .76) }
      const photoCanvas = document.createElement('canvas'); photoCanvas.width = photoImg.width; photoCanvas.height = photoImg.height; const photoCtx = photoCanvas.getContext('2d'); if (!photoCtx) throw new Error('Photo preview unavailable'); photoCtx.drawImage(photoImg, 0, 0)
      const downloadUrl = URL.createObjectURL(printBlob)
      const download = document.createElement('a'); download.href = downloadUrl; download.download = 'shoppy-' + template.id + '-print-300dpi.png'; download.click(); URL.revokeObjectURL(downloadUrl)
      onAddToCart?.({ templateName: template.name, photoName, photoDataUrl: makeThumb(photoCanvas), previewDataUrl: makeThumb(canvas), message, templateId: template.id, sourcePhotoKey, printArtworkKey, previewKey })
      setError('')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create the preview. Please check the uploaded artwork and photo.') } finally { setBusy(false) }
  }

    if (mode === 'admin') return <div className="design-admin">
    <div className="design-admin-head"><div><span className="eyebrow">SH OPPY / CREATIVE WORKSHOP</span><h2>Design Studio</h2><p>Upload frame artwork once, define the photo window and publish it for customers.</p></div><button className="button button-dark" onClick={newDesign}><Plus size={16}/> New design</button></div>
    <div className="design-admin-layout"><aside className="design-list"><div className="design-list-title"><Layers3 size={17}/> Saved templates <span>{templates.length}</span></div>{templates.map(t => <div className="design-list-row" key={t.id}><button className={'design-list-item ' + (activeId === t.id ? 'active' : '')} onClick={() => editDesign(t)}><span className="design-thumb">{t.overlay ? <img src={t.overlay} alt=""/> : <ImagePlus/>}</span><span><b>{t.name}</b><small>{t.published ? 'Published' : 'Draft'} · {t.widthMm} × {t.heightMm} mm</small></span></button><button className="design-delete" aria-label={'Delete ' + t.name} onClick={() => removeDesign(t.id)}><Trash2 size={14}/></button></div>)}{templates.length === 0 && <p className="design-muted">No templates yet. Create your first design.</p>}</aside>
      <section className="design-editor">{draft ? <><div className="design-editor-top"><div><h3>Edit template</h3><span>Templates are stored in the Shoppy database; artwork is kept in private object storage.</span></div><button className="button button-dark" onClick={() => void saveDesign()} disabled={busy}><Save size={15}/>{busy ? 'Saving…' : saved ? 'Saved' : 'Save design'}</button></div>
        <div className="design-editor-grid"><div className="design-canvas-wrap"><div className="design-canvas admin-canvas" style={{ aspectRatio: draft.widthMm + " / " + draft.heightMm }}><div className="design-slot-guide" style={{ left: draft.slot.x + '%', top: draft.slot.y + '%', width: draft.slot.width + '%', height: draft.slot.height + '%' }}><span>Customer photo area</span></div>{draft.overlay && <img className="design-overlay" src={draft.overlay} alt="Frame artwork preview"/>}</div><p className="design-muted">The outlined area marks where the customer photo will be placed beneath the transparent frame.</p></div>
          <div className="design-controls"><label>Design name<input value={draft.name} onChange={e => updateDraft({ name: e.target.value })}/></label><label>Linked product ID<input value={draft.productId} onChange={e => updateDraft({ productId: e.target.value })} placeholder="e.g. p1"/></label><label className="design-upload"><Upload size={17}/> Upload frame artwork <small>Transparent PNG · max 8 MB</small><input type="file" accept="image/png" onChange={e => void uploadOverlay(e.target.files?.[0])}/></label>
            <div className="design-control-section"><b><SlidersHorizontal size={15}/> Photo window position</b>{([['x','Left (%)'],['y','Top (%)'],['width','Width (%)'],['height','Height (%)']] as const).map(([key,label]) => <label key={key}>{label}<input type="number" min={0} max={100} value={draft.slot[key]} onChange={e => updateSlot({ [key]: Math.max(0, Math.min(100, Number(e.target.value))) })}/></label>)}</div>
            <div className="design-control-section two-col"><label>Print width (mm)<input type="number" min="30" max="400" value={draft.widthMm} onChange={e => updateDraft({ widthMm: Math.max(30, Math.min(400, Number(e.target.value))) })}/></label><label>Print height (mm)<input type="number" min="30" max="400" value={draft.heightMm} onChange={e => updateDraft({ heightMm: Math.max(30, Math.min(400, Number(e.target.value))) })}/></label></div>
            <label className="design-publish"><input type="checkbox" checked={draft.published} onChange={e => updateDraft({ published: e.target.checked })}/> Publish this design to the storefront</label>
            {error && <p className="design-error">{error}</p>}<button className="button button-dark design-save-mobile" onClick={() => void saveDesign()} disabled={busy}><Save size={15}/> Save template</button>
          </div></div></> : <div className="design-empty"><ImagePlus size={35}/><h3>Create your first frame design</h3><p>Upload transparent frame artwork, then position the photo window over the opening.</p><button className="button button-dark" onClick={newDesign}>Create a design <ArrowLeft size={15}/></button></div>}
      </section></div>
  </div>

  const template = published.find(t => t.id === customerTemplateId) ?? published[0]
  return <div className="design-customer-shell"><div className="design-customer-card"><div className="design-customer-head"><div><span className="eyebrow">MAKE IT YOURS</span><h2>Create your keepsake</h2><p>{productName ?? 'Choose a frame design, add your photo and preview your gift.'}</p></div><button className="modal-close" onClick={onClose}><X/></button></div>
    {published.length ? <><div className="design-customer-grid"><div className="design-preview-column"><div className="design-canvas customer-canvas" style={{ aspectRatio: template ? template.widthMm + " / " + template.heightMm : "1 / 1" }}>{photo && template && <img className="design-photo" src={photo} alt="Your uploaded photo" style={{ left: template.slot.x + '%', top: template.slot.y + '%', width: template.slot.width + '%', height: template.slot.height + '%', transform: 'scale(' + zoom + ') translate(' + offsetX + '%, ' + offsetY + '%)' }}/>}{template?.overlay && <img className="design-overlay" src={template.overlay} alt="Selected frame design"/>}{!photo && <div className="design-photo-placeholder"><ImagePlus size={30}/><span>Your photo will appear here</span></div>}</div><div className="design-template-choices">{published.map(t => <button key={t.id} className={t.id === template?.id ? 'active' : ''} onClick={() => setCustomerTemplateId(t.id)}>{t.overlay && <img src={t.overlay} alt=""/>}<span>{t.name}</span></button>)}</div></div>
      <div className="design-customer-controls"><label className="design-upload customer-upload"><Upload size={18}/> {photo ? 'Change your photo' : 'Upload your photo'}<small>JPG, PNG or WebP · max 15 MB</small><input type="file" accept="image/*" onChange={e => void selectPhoto(e.target.files?.[0])}/></label>
        <div className="design-control-section"><b>Adjust your photo</b><label>Zoom <input type="range" min="1" max="2.5" step=".05" value={zoom} onChange={e => setZoom(Number(e.target.value))}/></label><label>Horizontal position <input type="range" min="-40" max="40" value={offsetX} onChange={e => setOffsetX(Number(e.target.value))}/></label><label>Vertical position <input type="range" min="-40" max="40" value={offsetY} onChange={e => setOffsetY(Number(e.target.value))}/></label></div>
        <label className="design-message-field">Add a name or short message (optional)<input maxLength={48} value={message} onChange={e => setMessage(e.target.value)} placeholder="e.g. Our favourite memories"/></label>
        <p className="design-print-note"><Sparkles size={15}/> Preview is rendered at 300 DPI based on this template's print dimensions.</p>
        {error && <p className="design-error">{error}</p>}<button className="button button-dark design-add-button" onClick={() => void exportPreview()} disabled={!photo || busy}><Check size={16}/> Use this design & add to bag</button>
      </div></div></> : <div className="design-empty"><ImagePlus size={35}/><h3>No published designs yet</h3><p>Our team is preparing a frame design for this product. Please check back soon.</p></div>}
  </div></div>
}
