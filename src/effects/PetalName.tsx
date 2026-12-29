import { useEffect, useRef } from 'react'
import { isLite } from '../lib/motion'
import { fitCanvas, whileVisible } from './loop'

type Petal = { x: number; y: number; vx: number; vy: number; tx: number; ty: number; turn: number; sprite: number }
const colours = ['#C9155B', '#FFB01F', '#E98A00', '#7A1458', '#E0296F']

/** The name written in petals. They scatter from your finger and find their way back. */
export default function PetalName({ name, font }: { name: string; font: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const retarget = useRef<() => void>(() => undefined)
  const text = useRef({ name, font }); text.current = { name, font }
  useEffect(() => {
    const el = canvas.current!, ctx = el.getContext('2d')!, petals: Petal[] = []
    const finger = { x: -999, y: -999 }
    let size = 10
    const sprites = colours.map(c => { const s = document.createElement('canvas'); s.width = 20; s.height = 12; const g = s.getContext('2d')!; g.fillStyle = c; g.beginPath(); g.ellipse(10, 6, 9.5, 5, 0, 0, 7); g.fill(); return s })
    const aim = () => {
      const W = el.clientWidth, H = el.clientHeight; if (!W) return
      const probe = document.createElement('canvas'); probe.width = W; probe.height = H
      const g = probe.getContext('2d', { willReadFrequently: true })!, face = (px: number) => `400 ${px}px ${text.current.font}, Mukta, sans-serif`
      g.font = face(100)
      const px = Math.min(H * .78, 100 * W * .86 / Math.max(1, g.measureText(text.current.name || ' ').width))
      g.font = face(px); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text.current.name, W / 2, H / 2)
      const data = g.getImageData(0, 0, W, H).data, spots: [number, number][] = []
      let ink = 0; for (let i = 3; i < data.length; i += 16) if (data[i] > 128) ink++
      const step = Math.max(3, Math.sqrt(ink * 4 / 950))
      size = Math.max(5.5, Math.min(11, step * 1.7))
      for (let y = step / 2; y < H; y += step) for (let x = step / 2; x < W; x += step) if (data[(Math.floor(y) * W + Math.floor(x)) * 4 + 3] > 128) spots.push([x, y])
      for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]] }
      while (petals.length < spots.length) petals.push({ x: Math.random() * W, y: Math.random() * H * 2 - H / 2, vx: 0, vy: 0, tx: 0, ty: 0, turn: Math.random() * 6, sprite: petals.length % colours.length })
      petals.length = spots.length
      petals.forEach((p, i) => { [p.tx, p.ty] = spots[i] })
      if (isLite()) place(); else loop.wake()
    }
    const paint = () => {
      const ratio = fitCanvas(el); let energy = 0
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, el.width, el.height)
      for (const p of petals) {
        const dx = p.x - finger.x, dy = p.y - finger.y, d = dx * dx + dy * dy
        if (d < 5200) { const push = (1 - d / 5200) * 4.6, far = Math.sqrt(d) || 1; p.vx += dx / far * push; p.vy += dy / far * push }
        p.vx = (p.vx + (p.tx - p.x) * .022) * .86; p.vy = (p.vy + (p.ty - p.y) * .022) * .86
        p.x += p.vx; p.y += p.vy; energy += Math.abs(p.vx) + Math.abs(p.vy)
        const a = p.turn + (p.vx + p.vy) * .15, c = Math.cos(a) * ratio, s = Math.sin(a) * ratio
        ctx.setTransform(c, s, -s, c, p.x * ratio, p.y * ratio); ctx.drawImage(sprites[p.sprite], -size / 2, -size * .3, size, size * .6)
      }
      return energy > petals.length * .02
    }
    // Without motion the petals simply take their places.
    const place = () => { petals.forEach(p => { p.x = p.tx; p.y = p.ty; p.vx = p.vy = 0 }); paint() }
    const loop = whileVisible(el, paint, place)
    retarget.current = aim
    const move = (e: globalThis.PointerEvent) => { const b = el.getBoundingClientRect(); finger.x = e.clientX - b.left; finger.y = e.clientY - b.top; loop.wake() }
    const leave = () => { finger.x = finger.y = -999; loop.wake() }
    for (const type of ['pointermove', 'pointerdown'] as const) el.addEventListener(type, move)
    for (const type of ['pointerleave', 'pointerup', 'pointercancel'] as const) el.addEventListener(type, leave)
    addEventListener('resize', aim)
    return () => { loop.stop(); removeEventListener('resize', aim) }
  }, [])
  useEffect(() => { let active = true; document.fonts.load(`400 40px ${font}`, name || 'a').catch(() => undefined).finally(() => { if (active) retarget.current() }); return () => { active = false } }, [name, font])
  return <canvas ref={canvas} className="petal-name" aria-hidden="true" />
}
