import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ArrowClockwiseIcon, ArrowCounterClockwiseIcon, DownloadSimpleIcon, FrameCornersIcon, ImageIcon, ShoppingBagIcon, SlidersHorizontalIcon, StickerIcon, TextTIcon, TrashIcon, UploadSimpleIcon, WarningIcon } from '@phosphor-icons/react'
import '@fontsource/kalam/700.css'
import { artworkUrl, templateSlots, uploadPrivateImage, type ApiTemplate } from '../lib/api'
import { isLite } from '../lib/motion'
import { errorText } from '../lib/store'
import { Dialog, Empty, useUi } from '../components/ui'
import { applyLook, drawDesign, fonts, inks, layerBox, loadImage, looks, placePhoto, plainLook, printSize, shrinkPhoto, stickers, toBlob, type Design, type Layer, type PhotoSpot, type Picture } from './render'

export type DesignResult = { templateId: string; templateName: string; photoName: string; message: string; previewDataUrl: string; sourcePhotoKey: string; sourcePhotoKeys: string[]; printArtworkKey: string; previewKey: string; printDpi: number }
type Props = { templates: ApiTemplate[]; productName: string; isSample: boolean; token: string; onSignIn: () => void; onAdd: (result: DesignResult) => void; onClose: () => void }
type StoredPhoto = { file: File; name: string; base: HTMLCanvasElement; width: number; height: number; thumb: string; looked?: { key: string; canvas: HTMLCanvasElement } }
type Pick = { kind: 'spot'; index: number } | { kind: 'layer'; id: string } | null
type Tab = 'frame' | 'photos' | 'look' | 'text' | 'stickers'

const tabs: { id: Tab; label: string; Icon: typeof ImageIcon }[] = [
  { id: 'frame', label: 'Frame', Icon: FrameCornersIcon }, { id: 'photos', label: 'Photos', Icon: ImageIcon }, { id: 'look', label: 'Look', Icon: SlidersHorizontalIcon },
  { id: 'text', label: 'Text', Icon: TextTIcon }, { id: 'stickers', label: 'Stickers', Icon: StickerIcon },
]
const newId = () => Math.random().toString(36).slice(2, 10)
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))
const levelTurn = (deg: number) => { const d = ((deg + 180) % 360 + 360) % 360 - 180; return Math.abs(d) < 3 ? 0 : d }
/** The resize handle sits on the side nearest the middle, so it never falls off the artwork. */
const handleY = (l: Layer, edge: number) => l.y > .5 ? -edge : edge
const settleIn = (start: number | undefined, length: number) => { if (start == null) return 1; const t = clamp((performance.now() - start) / length, 0, 1) - 1; return 1 + 2.1 * t * t * t + 1.1 * t * t }
const MAX_PHOTO = 15 * 1024 * 1024

export default function Studio({ templates, productName, isSample, token, onSignIn, onAdd, onClose }: Props) {
  const { notify, confirm } = useUi()
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '')
  const template = templates.find(t => t.id === templateId) ?? templates[0]
  const slots = useMemo(() => template ? templateSlots(template) : [], [template])
  const [design, setDesign] = useState<Design>({ spots: [], layers: [], look: plainLook })
  const [pick, setPick] = useState<Pick>(null)
  const [tab, setTab] = useState<Tab>('photos')
  const [busy, setBusy] = useState('')
  const [, redraw] = useState(0)
  const filled = design.spots.filter(Boolean).length
  const [history, setHistory] = useState<{ past: Design[]; future: Design[] }>({ past: [], future: [] })

  const canvas = useRef<HTMLCanvasElement>(null)
  const photos = useRef(new Map<string, StoredPhoto>())
  const pictures = useRef(new Map<string, Picture>())
  const overlay = useRef<HTMLImageElement | null>(null)
  const live = useRef(design); live.current = design
  const before = useRef<Design | null>(null)
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const drag = useRef<{ mode: 'move' | 'handle'; design: Design; start: { x: number; y: number }; gap: number; angle: number; moved: boolean } | null>(null)
  const entering = useRef<{ frame?: number; drops: Record<number, number> }>({ drops: {} })
  const loop = useRef(0)
  const ink = useRef<{ before: HTMLCanvasElement; start: number } | null>(null)
  const guides = useRef({ x: false, y: false })
  const fileInput = useRef<HTMLInputElement>(null)
  const targetSpot = useRef(0)

  /* ---------- history ---------- */
  const change = (next: Design) => { setHistory(h => ({ past: [...h.past.slice(-39), live.current], future: [] })); setDesign(next) }
  /** For sliders and gestures: one undo step for the whole movement. */
  const begin = () => { before.current ??= live.current }
  const settle = () => {
    const start = before.current; before.current = null
    if (start && start !== live.current) setHistory(h => ({ past: [...h.past.slice(-39), start], future: [] }))
  }
  const undo = () => { const last = history.past.at(-1); if (!last) return; setHistory(h => ({ past: h.past.slice(0, -1), future: [live.current, ...h.future] })); setDesign(last); setPick(null) }
  const redo = () => { const next = history.future[0]; if (!next) return; setHistory(h => ({ past: [...h.past, live.current], future: h.future.slice(1) })); setDesign(next); setPick(null) }
  const patchSpot = (d: Design, i: number, p: Partial<PhotoSpot>): Design => ({ ...d, spots: d.spots.map((s, n) => n === i && s ? { ...s, ...p } : s) })
  const patchLayer = (d: Design, id: string, p: Partial<Layer>): Design => ({ ...d, layers: d.layers.map(l => l.id === id ? { ...l, ...p } : l) })

  /* ---------- drawing ---------- */
  const lookKey = JSON.stringify(design.look)
  const photoPicture = useCallback((id: string): Picture | undefined => {
    const p = photos.current.get(id); if (!p) return
    const key = JSON.stringify(live.current.look)
    if (p.looked?.key !== key) p.looked = { key, canvas: applyLook(p.base, live.current.look) }
    return { source: p.looked.canvas, width: p.width, height: p.height }
  }, [])
  const paint = useCallback(() => {
    const el = canvas.current, ctx = el?.getContext('2d'); if (!el || !ctx || !template) return
    const W = el.width, H = el.height
    drawDesign(ctx, W, H, live.current, { slots, overlay: overlay.current ?? undefined, photo: photoPicture, sticker: n => pictures.current.get(n) }, true, { frame: settleIn(entering.current.frame, 520), drop: i => settleIn(entering.current.drops[i], 460) })
    // A new look soaks in from the middle like ink; the old picture stays outside the stain.
    if (ink.current) {
      const t = (performance.now() - ink.current.start) / 900
      if (t >= 1) ink.current = null
      else {
        const reach = Math.hypot(W, H) * .62 * (t * t * (3 - 2 * t)), stain = () => { ctx.beginPath(); for (let i = 0; i <= 72; i++) { const a = i / 72 * Math.PI * 2, r = reach * (1 + .1 * Math.sin(a * 5 + t * 4) + .06 * Math.sin(a * 11 - t * 6) + .035 * Math.sin(a * 23)); ctx.lineTo(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r) } ctx.closePath() }
        ctx.save(); stain(); ctx.rect(0, 0, W, H); ctx.clip('evenodd'); ctx.drawImage(ink.current.before, 0, 0); ctx.restore()
        for (const [width, colour] of [[W * .05, '#7a145833'], [W * .02, '#7a145866']] as const) { stain(); ctx.lineWidth = width; ctx.strokeStyle = colour; ctx.stroke() }
      }
    }
    const latest = Math.max(ink.current ? performance.now() : 0, entering.current.frame ?? 0, ...Object.values(entering.current.drops))
    cancelAnimationFrame(loop.current)
    if (performance.now() - latest < 540) loop.current = requestAnimationFrame(() => redraw(n => n + 1))
    const line = Math.max(2, W * .004)
    if (guides.current.x || guides.current.y) {
      ctx.strokeStyle = '#0A6C74'; ctx.lineWidth = line; ctx.beginPath()
      if (guides.current.x) { ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H) }
      if (guides.current.y) { ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2) }
      ctx.stroke()
    }
    if (pick?.kind === 'layer') {
      const l = live.current.layers.find(x => x.id === pick.id); if (!l) return
      const { hw, hh } = layerBox(ctx, l, W, pictures.current.get(l.value)), pad = W * .015
      ctx.save(); ctx.translate(l.x * W, l.y * H); ctx.rotate(l.turn * Math.PI / 180)
      for (const [color, width] of [['#fff', line * 2.2], ['#34123F', line]] as const) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.strokeRect(-hw - pad, -hh - pad, (hw + pad) * 2, (hh + pad) * 2) }
      ctx.fillStyle = '#C9155B'; ctx.strokeStyle = '#fff'; ctx.lineWidth = line * 1.5; ctx.beginPath(); ctx.arc(hw + pad, handleY(l, hh + pad), W * .025, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore()
    } else if (pick?.kind === 'spot' && slots.length > 1) {
      const s = slots[pick.index]; if (!s) return
      ctx.strokeStyle = '#34123F'; ctx.lineWidth = line * 1.5; ctx.setLineDash([line * 4, line * 3]); ctx.strokeRect(s.x / 100 * W, s.y / 100 * H, s.width / 100 * W, s.height / 100 * H); ctx.setLineDash([])
    }
  }, [template, slots, pick, photoPicture])
  // One paint per screen refresh, however fast the finger moves.
  useEffect(() => { const id = requestAnimationFrame(paint); return () => cancelAnimationFrame(id) })

  useEffect(() => {
    if (!template) return
    let active = true
    overlay.current = null
    setDesign(d => ({ ...d, spots: slots.map((_, i) => d.spots[i] ?? null) }))
    artworkUrl(template).then(loadImage).then(img => { if (active) { overlay.current = img; if (!isLite()) entering.current.frame = performance.now(); redraw(n => n + 1) } })
      .catch(() => { if (active) notify('This frame could not be loaded. Choose another one or try again.') })
    return () => { active = false }
  }, [template, slots, notify])
  useEffect(() => {
    stickers.forEach(name => void loadImage(`/cutouts/${name}.svg`).then(img => { pictures.current.set(name, { source: img, width: img.naturalWidth, height: img.naturalHeight }); redraw(n => n + 1) }).catch(() => undefined))
  }, [])
  const textKey = design.layers.filter(l => l.kind === 'text').map(l => l.font + l.value).join('|')
  useEffect(() => {
    const texts = live.current.layers.filter(l => l.kind === 'text')
    void Promise.all(texts.map(l => document.fonts.load(`700 20px ${l.font}`, l.value))).then(() => redraw(n => n + 1)).catch(() => undefined)
  }, [textKey])

  const soak = () => { const el = canvas.current; if (isLite() || !el || !filled) return; const before = document.createElement('canvas'); before.width = el.width; before.height = el.height; before.getContext('2d')?.drawImage(el, 0, 0); ink.current = { before, start: performance.now() } }

  /* ---------- photos ---------- */
  const choose = (index: number) => { targetSpot.current = index; fileInput.current?.click() }
  const addPhotos = async (list: FileList | null) => {
    if (!list?.length) return
    setBusy('Opening your photo')
    let index = targetSpot.current, next = live.current
    try {
      for (const file of [...list].slice(0, slots.length)) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { notify(`${file.name} is not a JPG, PNG or WebP photo.`); continue }
        if (file.size > MAX_PHOTO) { notify(`${file.name} is larger than 15 MB.`); continue }
        const small = await shrinkPhoto(file, isLite() ? 720 : 1200)
        const tiny = document.createElement('canvas'), k = 96 / Math.max(small.canvas.width, small.canvas.height)
        tiny.width = small.canvas.width * k; tiny.height = small.canvas.height * k; tiny.getContext('2d')?.drawImage(small.canvas, 0, 0, tiny.width, tiny.height)
        const id = newId()
        photos.current.set(id, { file, name: file.name, base: small.canvas, width: small.width, height: small.height, thumb: tiny.toDataURL('image/jpeg', .7) })
        next = { ...next, spots: slots.map((_, i) => i === index ? { photoId: id, zoom: 1, turn: 0, x: 0, y: 0 } : next.spots[i] ?? null) }
        if (!isLite()) entering.current.drops[index] = performance.now() + index * 60
        setPick({ kind: 'spot', index })
        const empty = next.spots.findIndex(s => !s); index = empty >= 0 ? empty : (index + 1) % slots.length
      }
      if (next !== live.current) change(next)
    } catch (e) { notify(errorText(e, 'That photo could not be opened.')) } finally { setBusy('') }
  }

  /* ---------- gestures ---------- */
  const point = (e: PointerEvent) => { const el = canvas.current!, b = el.getBoundingClientRect(); return { x: (e.clientX - b.left) / b.width * el.width, y: (e.clientY - b.top) / b.height * el.height } }
  const spotAt = (x: number, y: number) => { const el = canvas.current!; return slots.findIndex(s => x >= s.x / 100 * el.width && x <= (s.x + s.width) / 100 * el.width && y >= s.y / 100 * el.height && y <= (s.y + s.height) / 100 * el.height) }
  const local = (l: Layer, x: number, y: number) => { const el = canvas.current!, a = -l.turn * Math.PI / 180, dx = x - l.x * el.width, dy = y - l.y * el.height; return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) } }
  const spread = () => { const [a, b] = [...fingers.current.values()]; return { gap: Math.hypot(b.x - a.x, b.y - a.y), angle: Math.atan2(b.y - a.y, b.x - a.x), start: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } } }

  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    if (busy) return
    const p = point(e), el = canvas.current!, ctx = el.getContext('2d')!
    try { el.setPointerCapture(e.pointerId) } catch { /* pointer already released */ }
    fingers.current.set(e.pointerId, p)
    if (fingers.current.size === 2) { drag.current = { mode: 'move', design: live.current, moved: true, ...spread() }; return }
    if (fingers.current.size > 2) return
    let next: Pick = null, mode: 'move' | 'handle' = 'move'
    const reach = Math.max(el.width * .045, 22 * el.width / el.clientWidth)
    if (pick?.kind === 'layer') {
      const l = design.layers.find(x => x.id === pick.id)
      if (l) { const { hw, hh } = layerBox(ctx, l, el.width, pictures.current.get(l.value)), q = local(l, p.x, p.y), pad = el.width * .015; if (Math.hypot(q.x - hw - pad, q.y - handleY(l, hh + pad)) < reach) { next = pick; mode = 'handle' } }
    }
    if (!next) for (const l of [...design.layers].reverse()) {
      const { hw, hh } = layerBox(ctx, l, el.width, pictures.current.get(l.value)), q = local(l, p.x, p.y)
      if (Math.abs(q.x) < hw + 8 && Math.abs(q.y) < hh + 8) { next = { kind: 'layer', id: l.id }; break }
    }
    if (!next) { const i = spotAt(p.x, p.y); if (i >= 0) next = { kind: 'spot', index: i } }
    setPick(next)
    begin()
    const l = next?.kind === 'layer' ? design.layers.find(x => x.id === (next as { id: string }).id) : undefined
    const cx = l ? l.x * el.width : 0, cy = l ? l.y * el.height : 0
    drag.current = { mode, design: live.current, start: p, gap: Math.hypot(p.x - cx, p.y - cy), angle: Math.atan2(p.y - cy, p.x - cx), moved: false }
    if (l) setTab(l.kind === 'text' ? 'text' : 'stickers')
  }
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!fingers.current.has(e.pointerId) || !drag.current || !pick) return
    const p = point(e), el = canvas.current!, d = drag.current
    fingers.current.set(e.pointerId, p)
    const two = fingers.current.size >= 2, now = two ? spread() : null, at = now?.start ?? p
    const dx = at.x - d.start.x, dy = at.y - d.start.y
    if (Math.hypot(dx, dy) > 5) d.moved = true
    if (!d.moved) return
    if (pick.kind === 'layer') {
      const l = d.design.layers.find(x => x.id === pick.id); if (!l) return
      if (d.mode === 'handle' && !two) {
        const cx = l.x * el.width, cy = l.y * el.height
        setDesign(patchLayer(d.design, l.id, { size: clamp(l.size * Math.hypot(p.x - cx, p.y - cy) / Math.max(1, d.gap), .02, .9), turn: levelTurn(l.turn + (Math.atan2(p.y - cy, p.x - cx) - d.angle) * 180 / Math.PI) })); return
      }
      let x = clamp(l.x + dx / el.width, 0, 1), y = clamp(l.y + dy / el.height, 0, 1)
      guides.current = { x: Math.abs(x - .5) < .012, y: Math.abs(y - .5) < .012 }
      if (guides.current.x) x = .5
      if (guides.current.y) y = .5
      setDesign(patchLayer(d.design, l.id, { x, y, ...(now && { size: clamp(l.size * now.gap / d.gap, .02, .9), turn: levelTurn(l.turn + (now.angle - d.angle) * 180 / Math.PI) }) }))
    } else {
      const s = d.design.spots[pick.index], slot = slots[pick.index], stored = s && photos.current.get(s.photoId); if (!s || !slot || !stored) return
      const w = slot.width / 100 * el.width, h = slot.height / 100 * el.height
      const from = placePhoto(s, stored, w, h)
      const next: PhotoSpot = { ...s, x: (from.x + dx) / w, y: (from.y + dy) / h, ...(now && { zoom: clamp(s.zoom * now.gap / d.gap, 1, 5), turn: levelTurn(s.turn + (now.angle - d.angle) * 180 / Math.PI) }) }
      const held = placePhoto(next, stored, w, h)
      setDesign(patchSpot(d.design, pick.index, { ...next, x: held.x / w, y: held.y / h }))
    }
  }
  const up = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!fingers.current.delete(e.pointerId)) return
    if (fingers.current.size === 1) { const rest = [...fingers.current.values()][0]; drag.current = { mode: 'move', design: live.current, start: rest, gap: 1, angle: 0, moved: true }; return }
    if (fingers.current.size) return
    const tapped = e.type === 'pointerup' && !drag.current?.moved
    drag.current = null; guides.current = { x: false, y: false }
    settle(); redraw(n => n + 1)
    if (tapped && pick?.kind === 'spot' && !design.spots[pick.index]) choose(pick.index)
  }
  // React attaches wheel listeners passively, so zooming needs its own to stop the page scrolling.
  const wheelPick = useRef<(e: WheelEvent) => void>(() => undefined)
  wheelPick.current = e => {
    if (!pick) return
    e.preventDefault(); begin()
    const k = Math.exp(-e.deltaY * .0015)
    if (pick.kind === 'spot') { const s = live.current.spots[pick.index]; if (s) setDesign(patchSpot(live.current, pick.index, { zoom: clamp(s.zoom * k, 1, 5) })) }
    else { const l = live.current.layers.find(x => x.id === pick.id); if (l) setDesign(patchLayer(live.current, l.id, { size: clamp(l.size * k, .02, .9) })) }
    window.clearTimeout(wheelDone.current); wheelDone.current = window.setTimeout(settle, 350)
  }
  const wheelDone = useRef(0)
  useEffect(() => { const el = canvas.current; if (!el) return; const on = (e: WheelEvent) => wheelPick.current(e); el.addEventListener('wheel', on, { passive: false }); return () => el.removeEventListener('wheel', on) }, [template])

  const keys = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return }
    if (e.target !== canvas.current || !pick) return
    const step = e.shiftKey ? .05 : .01, by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
    if (by) {
      e.preventDefault()
      if (pick.kind === 'layer') { const l = design.layers.find(x => x.id === pick.id); if (l) change(patchLayer(design, l.id, { x: clamp(l.x + by[0], 0, 1), y: clamp(l.y + by[1], 0, 1) })) }
      else { const s = design.spots[pick.index]; if (s) change(patchSpot(design, pick.index, { x: s.x + by[0], y: s.y + by[1] })) }
    } else if (e.key === 'Delete' || e.key === 'Backspace') remove()
  }
  const remove = () => {
    if (!pick) return
    change(pick.kind === 'layer' ? { ...design, layers: design.layers.filter(l => l.id !== pick.id) } : { ...design, spots: design.spots.map((s, i) => i === pick.index ? null : s) })
    if (pick.kind === 'layer') setPick(null)
  }
  const addLayer = (kind: Layer['kind'], value: string) => {
    if (design.layers.length >= 20) { notify('A design can hold 20 pieces of text and stickers.'); return }
    const l: Layer = { id: newId(), kind, value, font: fonts[0].css, color: inks[2], size: (kind === 'text' ? .09 : .16) * Math.min(1, template.height_mm / template.width_mm * 1.2), turn: 0, x: .5, y: kind === 'text' ? .88 : .5 }
    change({ ...design, layers: [...design.layers, l] }); setPick({ kind: 'layer', id: l.id })
  }

  /* ---------- saving ---------- */
  const ready = slots.length > 0 && filled === slots.length
  const blurry = template && design.spots.some((s, i) => {
    const p = s && photos.current.get(s.photoId), slot = slots[i]; if (!s || !p || !slot) return false
    const w = slot.width / 100 * template.width_mm / 25.4, h = slot.height / 100 * template.height_mm / 25.4
    return 1 / placePhoto(s, p, w, h).scale < 120
  })
  const renderPrint = async () => {
    if (!template || !overlay.current) throw new Error('The frame is still loading. Try again in a moment.')
    const full = new Map<string, Picture>()
    const attempt = async (pixels: number) => {
      const size = printSize(template.width_mm, template.height_mm, pixels), out = document.createElement('canvas')
      out.width = size.width; out.height = size.height
      const ctx = out.getContext('2d'); if (!ctx) return null
      full.clear()
      // Reopen the originals one at a time, only as large as this print needs.
      for (const [i, s] of design.spots.entries()) {
        const p = s && photos.current.get(s.photoId); if (!s || !p) continue
        const w = slots[i].width / 100 * size.width, h = slots[i].height / 100 * size.height, placed = placePhoto(s, p, w, h)
        const big = await shrinkPhoto(p.file, Math.min(4096, Math.ceil(Math.max(placed.dw, placed.dh))))
        full.set(s.photoId, { source: applyLook(big.canvas, design.look), width: p.width, height: p.height })
      }
      await Promise.all(design.layers.filter(l => l.kind === 'text').map(l => document.fonts.load(`700 20px ${l.font}`, l.value)))
      drawDesign(ctx, size.width, size.height, design, { slots, overlay: overlay.current!, photo: id => full.get(id), sticker: n => pictures.current.get(n) })
      let print = await toBlob(out, 'image/png')
      if (print && print.size > MAX_PHOTO) print = await toBlob(out, 'image/jpeg', .95)
      if (!print) return null
      const k = Math.min(1, 1000 / Math.max(out.width, out.height)), small = document.createElement('canvas')
      small.width = Math.round(out.width * k); small.height = Math.round(out.height * k); small.getContext('2d')?.drawImage(out, 0, 0, small.width, small.height)
      const preview = await toBlob(small, 'image/jpeg', .85)
      const tiny = document.createElement('canvas'), t = 320 / Math.max(small.width, small.height)
      tiny.width = small.width * t; tiny.height = small.height * t; tiny.getContext('2d')?.drawImage(small, 0, 0, tiny.width, tiny.height)
      out.width = out.height = 1
      return preview && { print, preview, thumb: tiny.toDataURL('image/jpeg', .72), dpi: size.dpi }
    }
    const made = await attempt(16_700_000) ?? await attempt(6_000_000)
    if (!made) throw new Error('This device ran out of memory. Close other tabs and try again.')
    return made
  }
  const extension = (b: Blob) => b.type === 'image/png' ? 'png' : 'jpg'
  const download = async () => {
    try {
      setBusy('Making the print file')
      const { print, dpi } = await renderPrint(), url = URL.createObjectURL(print), a = document.createElement('a')
      a.href = url; a.download = `shoppy-design-${dpi}dpi.${extension(print)}`; a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 4000)
    } catch (e) { notify(errorText(e, 'The print file could not be made.')) } finally { setBusy('') }
  }
  const add = async () => {
    if (!template) return
    if (!token) { notify('Sign in to keep your photos private to your account. Your design stays open.'); onSignIn(); return }
    if (blurry && !await confirm({ title: 'This photo may print blurry', detail: 'It is small for the size of the print. A larger original, or less zoom, will look sharper.', action: 'Use it anyway' })) return
    try {
      setBusy('Making the print file')
      const { print, preview, thumb, dpi } = await renderPrint()
      setBusy('Uploading')
      const used = [...new Set(design.spots.map(s => s!.photoId))].map(id => photos.current.get(id)!)
      const [printArtworkKey, previewKey, ...sourcePhotoKeys] = await Promise.all([
        uploadPrivateImage(new File([print], 'print.' + extension(print), { type: print.type }), token),
        uploadPrivateImage(new File([preview], 'preview.jpg', { type: 'image/jpeg' }), token),
        ...used.map(p => uploadPrivateImage(p.file, token)),
      ])
      onAdd({ templateId: template.id, templateName: template.name, photoName: used.map(p => p.name).join(', '), message: design.layers.filter(l => l.kind === 'text').map(l => l.value.trim()).filter(Boolean).join(' / ').slice(0, 500), previewDataUrl: thumb, sourcePhotoKey: sourcePhotoKeys[0], sourcePhotoKeys, printArtworkKey, previewKey, printDpi: dpi })
    } catch (e) { notify(errorText(e, 'Your design could not be saved. It is still open, so you can try again.')) } finally { setBusy('') }
  }
  const close = async () => { if (!history.past.length || await confirm({ title: 'Leave this design?', detail: 'Your photos and changes will not be kept.', action: 'Leave', danger: true })) onClose() }

  /* ---------- controls ---------- */
  const spot = pick?.kind === 'spot' ? design.spots[pick.index] : null
  const layer = pick?.kind === 'layer' ? design.layers.find(l => l.id === pick.id) : undefined
  const slider = (label: string, value: number, min: number, max: number, step: number, set: (v: number) => void, unit = '') =>
    <label className="slider"><span>{label}<output>{Math.round(value * (step < 1 ? 100 : 1))}{unit}</output></span><input type="range" min={min} max={max} step={step} value={value} onPointerDown={begin} onChange={e => { begin(); set(Number(e.target.value)) }} onPointerUp={settle} onKeyUp={settle} onBlur={settle} /></label>
  const layerControls = layer && <div className="panel-block">
    {layer.kind === 'text' && <><label className="field">Text<input maxLength={60} value={layer.value} onFocus={begin} onBlur={settle} onChange={e => { begin(); setDesign(patchLayer(design, layer.id, { value: e.target.value })) }} /></label>
      <div className="choices">{fonts.map(f => <button key={f.css} className="chip" style={{ fontFamily: f.css + ', Mukta' }} aria-pressed={layer.font === f.css} onClick={() => change(patchLayer(design, layer.id, { font: f.css }))}>{f.label}</button>)}</div>
      <div className="choices">{inks.map(c => <button key={c} className="swatch" style={{ background: c }} aria-label={'Colour ' + c} aria-pressed={layer.color === c} onClick={() => change(patchLayer(design, layer.id, { color: c }))} />)}<input type="color" className="swatch" aria-label="Any colour" value={layer.color} onFocus={begin} onBlur={settle} onChange={e => { begin(); setDesign(patchLayer(design, layer.id, { color: e.target.value })) }} /></div></>}
    {slider('Size', layer.size, .02, .9, .01, v => setDesign(patchLayer(design, layer.id, { size: v })), '%')}
    {slider('Turn', layer.turn, -180, 180, 1, v => setDesign(patchLayer(design, layer.id, { turn: v })), '°')}
    <button className="btn btn-quiet" onClick={remove}><TrashIcon weight="duotone" />Remove</button></div>

  const longest = isLite() ? 640 : 1000
  const ratio = template ? template.width_mm / template.height_mm : 1
  return <Dialog label={'Design studio: ' + productName} variant="full" onClose={() => void close()}>
    {!template ? <Empty art="jharokha" title="No designs for this gift yet"><p>New frames are added often. Try another gift for now.</p></Empty> :
      <div className="studio" onKeyDown={keys}>
        <div className="studio-stage">
          <div className="studio-bar"><h2>{productName}</h2>
            <button className="icon-btn" aria-label="Undo" disabled={!history.past.length} onClick={undo}><ArrowCounterClockwiseIcon weight="bold" /></button>
            <button className="icon-btn" aria-label="Redo" disabled={!history.future.length} onClick={redo}><ArrowClockwiseIcon weight="bold" /></button></div>
          <div className="studio-canvas"><canvas ref={canvas} tabIndex={0} width={Math.round(ratio >= 1 ? longest : longest * ratio)} height={Math.round(ratio >= 1 ? longest / ratio : longest)} style={{ aspectRatio: String(ratio), '--ratio': ratio } as React.CSSProperties}
            aria-label="Your design. Drag to move, pinch or scroll to zoom, arrow keys to nudge." onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
            {busy && <div className="studio-busy" role="status"><img src="/real/rose.webp" alt="" width="54" />{busy}</div>}</div>
        </div>
        <div className="studio-tools">
          <div className="studio-tabs" role="tablist" aria-label="Editing tools">{tabs.map(({ id, label, Icon }) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}><Icon weight={tab === id ? 'fill' : 'duotone'} />{label}</button>)}</div>
          <div className="studio-panel" role="tabpanel">
            {tab === 'frame' && <div className="frame-grid">{templates.map(t => <button key={t.id} aria-pressed={t.id === template.id} onClick={() => { setTemplateId(t.id); setPick(null) }}><FrameThumb template={t} /><span>{t.name}</span></button>)}</div>}
            {tab === 'photos' && <><div className="photo-row">{slots.map((_, i) => { const s = design.spots[i], p = s && photos.current.get(s.photoId); return <button key={i} aria-pressed={pick?.kind === 'spot' && pick.index === i} aria-label={p ? `Photo ${i + 1}: ${p.name}` : `Add photo ${i + 1}`} onClick={() => p ? setPick({ kind: 'spot', index: i }) : choose(i)}>{p ? <img src={p.thumb} alt="" /> : <UploadSimpleIcon weight="duotone" />}</button> })}</div>
              {spot && pick?.kind === 'spot' ? <div className="panel-block">{slider('Zoom', spot.zoom, 1, 5, .01, v => setDesign(patchSpot(design, pick.index, { zoom: v })), '%')}{slider('Turn', spot.turn, -180, 180, 1, v => setDesign(patchSpot(design, pick.index, { turn: v })), '°')}
                <div className="choices"><button className="btn btn-quiet" onClick={() => change(patchSpot(design, pick.index, { turn: levelTurn(spot.turn + 90) }))}><ArrowClockwiseIcon weight="bold" />Quarter turn</button><button className="btn btn-quiet" onClick={() => choose(pick.index)}><ImageIcon weight="duotone" />Change photo</button></div></div>
                : <button className="btn btn-main" onClick={() => choose(Math.max(0, design.spots.findIndex(s => !s)))}><UploadSimpleIcon weight="bold" />{slots.length > 1 ? `Add ${slots.length} photos` : 'Add your photo'}</button>}
              <p className="hint">Drag the photo to move it. Pinch, or scroll, to zoom. JPG, PNG or WebP up to 15 MB.</p></>}
            {tab === 'look' && <><div className="look-grid">{looks.map(l => <button key={l.name} className="chip" aria-pressed={lookKey === JSON.stringify(l.look)} onClick={() => { soak(); change({ ...design, look: l.look }) }}>{l.name}</button>)}</div>
              <div className="panel-block">{([['Brightness', 'brightness', 60], ['Contrast', 'contrast', 60], ['Warmth', 'warmth', 60], ['Colour', 'colour', 100]] as const).map(([label, key, max]) => <div key={key}>{slider(label, design.look[key], -max, max, 1, v => setDesign({ ...design, look: { ...design.look, [key]: v } }))}</div>)}</div></>}
            {tab === 'text' && <>{layer?.kind === 'text' ? layerControls : <p className="hint">Add a name, a date or a line only they will understand. English and हिन्दी both work.</p>}<button className="btn btn-soft" onClick={() => addLayer('text', 'Your words')}><TextTIcon weight="bold" />Add text</button></>}
            {tab === 'stickers' && <><div className="sticker-grid">{stickers.map(s => <button key={s} aria-label={'Add ' + s.replace('-', ' ')} onClick={() => addLayer('sticker', s)}><img src={`/cutouts/${s}.svg`} alt="" /></button>)}</div>{layer?.kind === 'sticker' && layerControls}</>}
          </div>
          <div className="studio-foot">
            {blurry && <p className="warn"><WarningIcon weight="fill" />This photo may print blurry at this size.</p>}
            {!ready && filled > 0 && <p className="hint">{slots.length - filled} more {slots.length - filled === 1 ? 'photo' : 'photos'} to add.</p>}
            <div><button className="btn btn-quiet" disabled={!ready || !!busy} onClick={() => void download()} aria-label="Download print file"><DownloadSimpleIcon weight="bold" /></button>
              <button className="btn btn-main" disabled={!ready || !!busy || isSample} onClick={() => void add()}><ShoppingBagIcon weight="fill" />{isSample ? 'Sample, not for sale' : 'Add to bag'}</button></div></div>
        </div>
        <input ref={fileInput} type="file" hidden multiple={slots.length > 1} accept="image/jpeg,image/png,image/webp" onChange={e => { void addPhotos(e.target.files); e.target.value = '' }} />
      </div>}
  </Dialog>
}

function FrameThumb({ template }: { template: ApiTemplate }) {
  const [src, setSrc] = useState('')
  useEffect(() => { let active = true; artworkUrl(template).then(url => { if (active) setSrc(url) }).catch(() => undefined); return () => { active = false } }, [template])
  return src ? <img src={src} alt="" loading="lazy" /> : <FrameCornersIcon weight="duotone" />
}
