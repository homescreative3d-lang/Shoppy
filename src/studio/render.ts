import type { Slot, SlotShape } from '../lib/api'

/**
 * Everything the shopper sees and everything we print goes through drawDesign(), so the
 * preview and the print file cannot disagree. All positions are fractions of the artwork.
 */
export type PhotoSpot = { photoId: string; zoom: number; turn: number; x: number; y: number }
export type Layer = { id: string; kind: 'text' | 'sticker'; value: string; font: string; color: string; size: number; turn: number; x: number; y: number }
export type Look = { brightness: number; contrast: number; warmth: number; colour: number }
export type Design = { spots: (PhotoSpot | null)[]; layers: Layer[]; look: Look }
export type Picture = { source: CanvasImageSource; width: number; height: number }

export const plainLook: Look = { brightness: 0, contrast: 0, warmth: 0, colour: 0 }
export const looks: { name: string; look: Look }[] = [
  { name: 'Original', look: plainLook },
  { name: 'Marigold', look: { brightness: 6, contrast: 6, warmth: 34, colour: 12 } },
  { name: 'Monsoon', look: { brightness: 2, contrast: -8, warmth: -28, colour: -18 } },
  { name: 'Studio', look: { brightness: 8, contrast: 22, warmth: 4, colour: 10 } },
  { name: 'Old album', look: { brightness: 10, contrast: -18, warmth: 40, colour: -45 } },
  { name: 'Black and white', look: { brightness: 2, contrast: 16, warmth: 0, colour: -100 } },
]
export const fonts = [
  { label: 'Poster', css: '"Rozha One"' }, { label: 'Painted', css: '"Yatra One"' }, { label: 'Handwritten', css: 'Kalam' }, { label: 'Simple', css: 'Mukta' },
]
export const inks = ['#FFFFFF', '#34123F', '#C9155B', '#FFB01F', '#0A6C74', '#CFE6F5']
export const stickers = ['heart', 'flower-gold', 'flower-rani', 'leaf', 'diya', 'rakhi'] as const

export function shapePath(ctx: CanvasRenderingContext2D, shape: SlotShape, x: number, y: number, w: number, h: number) {
  ctx.beginPath()
  if (shape === 'circle') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
  else if (shape === 'heart') {
    const c = (a: number, b: number, c1: number, d: number, e: number, f: number) => ctx.bezierCurveTo(x + a * w, y + b * h, x + c1 * w, y + d * h, x + e * w, y + f * h)
    ctx.moveTo(x + .5 * w, y + .95 * h)
    c(.1, .65, 0, .45, 0, .28); c(0, .1, .13, 0, .27, 0); c(.38, 0, .47, .07, .5, .17); c(.53, .07, .62, 0, .73, 0); c(.87, 0, 1, .1, 1, .28); c(1, .45, .9, .65, .5, .95)
  } else if (shape === 'rounded') {
    const r = Math.min(w, h) * .08
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r)
  } else ctx.rect(x, y, w, h)
  ctx.closePath()
}

/** Scale and position that always keep the window covered, whatever the turn and drag. */
export function placePhoto(spot: PhotoSpot, pic: { width: number; height: number }, w: number, h: number) {
  const a = spot.turn * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a)
  const needW = Math.abs(cos) * w + Math.abs(sin) * h, needH = Math.abs(sin) * w + Math.abs(cos) * h
  const scale = Math.max(needW / pic.width, needH / pic.height) * spot.zoom
  const dw = pic.width * scale, dh = pic.height * scale
  const ox = spot.x * w, oy = spot.y * h
  const limit = (v: number, room: number) => Math.max(-room, Math.min(room, v))
  const u = limit(ox * cos + oy * sin, Math.max(0, (dw - needW) / 2)), v = limit(-ox * sin + oy * cos, Math.max(0, (dh - needH) / 2))
  return { a, dw, dh, scale, x: u * cos - v * sin, y: u * sin + v * cos }
}

export const layerFont = (l: Layer, width: number) => `700 ${l.size * width}px ${l.font}, Mukta, sans-serif`
/** Half-width and half-height of a layer in pixels, before turning. */
export function layerBox(ctx: CanvasRenderingContext2D, l: Layer, width: number, art?: Picture) {
  if (l.kind === 'sticker') { const w = l.size * width; return { hw: w / 2, hh: w / 2 * (art ? art.height / art.width : 1) } }
  ctx.font = layerFont(l, width)
  return { hw: Math.max(ctx.measureText(l.value || ' ').width / 2, l.size * width * .5), hh: l.size * width * .62 }
}

type Assets = { slots: Slot[]; overlay?: CanvasImageSource; photo: (id: string) => Picture | undefined; sticker: (name: string) => Picture | undefined }
/** Entrances, on screen only: 0 is off the artwork, 1 is in place (values above 1 overshoot). */
export type Entrance = { frame: number; drop: (slot: number) => number }
export function drawDesign(ctx: CanvasRenderingContext2D, W: number, H: number, design: Design, assets: Assets, editing = false, entrance?: Entrance) {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H)
  assets.slots.forEach((slot, i) => {
    const x = slot.x / 100 * W, y = slot.y / 100 * H, w = slot.width / 100 * W, h = slot.height / 100 * H
    const spot = design.spots[i], pic = spot ? assets.photo(spot.photoId) : undefined
    ctx.save()
    shapePath(ctx, slot.shape, x, y, w, h); ctx.clip()
    if (spot && pic) {
      const p = placePhoto(spot, pic, w, h)
      const drop = entrance?.drop(i) ?? 1
      ctx.translate(x + w / 2 + p.x, y + h / 2 + p.y - (1 - drop) * h); ctx.rotate(p.a + (1 - drop) * .35)
      ctx.drawImage(pic.source, -p.dw / 2, -p.dh / 2, p.dw, p.dh)
    } else if (editing) {
      ctx.fillStyle = '#F6E3EC'; ctx.fillRect(x, y, w, h)
      const r = Math.min(w, h) * .13
      ctx.strokeStyle = '#C9155B'; ctx.lineWidth = Math.max(2, W * .006); ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(x + w / 2 - r, y + h / 2); ctx.lineTo(x + w / 2 + r, y + h / 2); ctx.moveTo(x + w / 2, y + h / 2 - r); ctx.lineTo(x + w / 2, y + h / 2 + r); ctx.stroke()
    }
    ctx.restore()
  })
  if (assets.overlay) ctx.drawImage(assets.overlay, 0, ((entrance?.frame ?? 1) - 1) * H, W, H)
  for (const l of design.layers) {
    ctx.save()
    ctx.translate(l.x * W, l.y * H); ctx.rotate(l.turn * Math.PI / 180)
    if (l.kind === 'sticker') {
      const art = assets.sticker(l.value)
      if (art) { const { hw, hh } = layerBox(ctx, l, W, art); ctx.drawImage(art.source, -hw, -hh, hw * 2, hh * 2) }
    } else { ctx.font = layerFont(l, W); ctx.fillStyle = l.color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(l.value, 0, 0) }
    ctx.restore()
  }
}

export function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    // Without this a frame from private storage would lock the canvas and block saving.
    if (/^https?:/.test(src)) img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img); img.onerror = () => reject(new Error('A picture could not be loaded. Try again.')); img.src = src
  })
}

/** Decodes a photo and shrinks it so its longest side is at most `longest` pixels. */
export async function shrinkPhoto(file: Blob, longest: number) {
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    const factor = Math.min(1, longest / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * factor)); canvas.height = Math.max(1, Math.round(img.naturalHeight * factor))
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('This browser could not open the photo.')
    ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return { canvas, width: img.naturalWidth, height: img.naturalHeight }
  } finally { URL.revokeObjectURL(url) }
}

export const isPlain = (l: Look) => !l.brightness && !l.contrast && !l.warmth && !l.colour
/** Applies a look with plain pixel maths: canvas filters are missing in many Safari versions. */
export function applyLook(from: HTMLCanvasElement, look: Look): HTMLCanvasElement {
  if (isPlain(look)) return from
  const out = document.createElement('canvas'); out.width = from.width; out.height = from.height
  const ctx = out.getContext('2d', { willReadFrequently: true }); if (!ctx) return from
  ctx.drawImage(from, 0, 0)
  const curve = (shift: number) => Uint8ClampedArray.from({ length: 256 }, (_, v) => (v + look.brightness * 1.1 - 128) * (1 + look.contrast / 100) + 128 + shift)
  const red = curve(look.warmth * .55), green = curve(look.warmth * .12), blue = curve(look.warmth * -.55), colour = 1 + look.colour / 100
  // Work in bands so a large photo never needs a second full copy in memory.
  for (let top = 0; top < out.height; top += 256) {
    const band = ctx.getImageData(0, top, out.width, Math.min(256, out.height - top)), d = band.data
    for (let i = 0; i < d.length; i += 4) {
      const r = red[d[i]], g = green[d[i + 1]], b = blue[d[i + 2]], grey = r * .3 + g * .59 + b * .11
      d[i] = grey + (r - grey) * colour; d[i + 1] = grey + (g - grey) * colour; d[i + 2] = grey + (b - grey) * colour
    }
    ctx.putImageData(band, 0, top)
  }
  return out
}

/** Phones refuse canvases above roughly 16.7 million pixels, so very large prints drop below 300 DPI. */
export function printSize(widthMm: number, heightMm: number, maxPixels = 16_700_000) {
  const w = widthMm / 25.4 * 300, h = heightMm / 25.4 * 300, factor = Math.min(1, Math.sqrt(maxPixels / (w * h)))
  return { width: Math.floor(w * factor), height: Math.floor(h * factor), dpi: Math.floor(300 * factor) }
}
export const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality))
