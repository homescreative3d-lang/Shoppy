import { useEffect, useRef, type PointerEvent } from 'react'
import { fitCanvas, whileVisible } from './loop'

type Node = { x: number; y: number; px: number; py: number; pinned: boolean }
// Fewer threads on phones, so the cloth stays smooth there.
const small = innerWidth < 821, COLS = small ? 25 : 42, ROWS = small ? 12 : 17

/** A silk cover you can pull off the gift. A small cloth simulation drawn as shaded patches. */
export default function Silk({ dropped, onPulled, onGone }: { dropped: boolean; onPulled: () => void; onGone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const nodes = useRef<Node[]>([])
  const hand = useRef<{ x: number; y: number; from: { x: number; y: number }; held: { n: Node; dx: number; dy: number }[] } | null>(null)
  const gone = useRef(onGone); gone.current = onGone
  const release = () => { nodes.current.forEach(n => { n.pinned = false }); onPulled() }

  useEffect(() => {
    const el = canvas.current!, ctx = el.getContext('2d')!
    let W = 0, H = 0, restX = 0, restY = 0
    const lay = () => {
      W = el.clientWidth; H = el.clientHeight; restX = W * .9 / (COLS - 1); restY = H * .62 / (ROWS - 1)
      nodes.current = Array.from({ length: COLS * ROWS }, (_, i) => { const x = W * .05 + (i % COLS) * restX, y = H * .06 + Math.floor(i / COLS) * restY; return { x, y, px: x, py: y, pinned: i < COLS && (i % 5 === 0 || i === COLS - 1) } })
    }
    lay()
    const pull = (a: Node, b: Node, rest: number) => {
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, k = (d - rest) / d * .5
      if (!a.pinned) { a.x += dx * k; a.y += dy * k }
      if (!b.pinned) { b.x -= dx * k; b.y -= dy * k }
    }
    const loop = whileVisible(el, now => {
      const list = nodes.current, ratio = fitCanvas(el, small ? 1 : 1.5), breeze = Math.sin(now * .0011) * .05
      for (const n of list) {
        if (n.pinned) continue
        const vx = (n.x - n.px) * .972, vy = (n.y - n.py) * .972
        n.px = n.x; n.py = n.y; n.x += vx + breeze + Math.sin(now * .002 + n.y * .02) * .035; n.y += vy + .3
      }
      const h = hand.current
      if (h) for (const g of h.held) { g.n.x = h.x + g.dx; g.n.y = h.y + g.dy }
      for (let pass = 0; pass < (small ? 4 : 5); pass++) for (let i = 0; i < list.length; i++) { if (i % COLS < COLS - 1) pull(list[i], list[i + 1], restX); if (i + COLS < list.length) pull(list[i], list[i + COLS], restY) }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, W, H); ctx.lineWidth = 1.2
      let lowest = Infinity
      for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS - 1; c++) {
        const i = r * COLS + c, a = list[i], b = list[i + 1], d = list[i + COLS + 1], e = list[i + COLS]
        lowest = Math.min(lowest, a.y)
        // Light follows how each patch leans, plus soft standing folds.
        const lean = (b.y - a.y) / restX * .9 + (e.x - a.x) / restY * .7, fold = Math.sin(c / COLS * 23.5 + r / ROWS * 2.2 + Math.sin(now * .0009 + r * .2) * .5) * .5
        const light = Math.max(0, Math.min(1, .48 + fold * .42 + lean * .55)), border = r > ROWS * .8 - 1 || c < COLS * .04 || c > COLS * .92
        const colour = border ? `hsl(${36 + light * 8} 92% ${38 + light * 34}%)` : `hsl(${334 - light * 8} ${74 + light * 8}% ${23 + light * 38}%)`
        ctx.fillStyle = ctx.strokeStyle = colour
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(d.x, d.y); ctx.lineTo(e.x, e.y); ctx.closePath(); ctx.fill(); ctx.stroke()
      }
      if (lowest > H) { gone.current(); return false }
    }, () => gone.current())
    addEventListener('resize', lay)
    return () => { loop.stop(); removeEventListener('resize', lay) }
  }, [])
  useEffect(() => { if (dropped) release() }, [dropped])

  const at = (e: PointerEvent) => { const b = canvas.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top } }
  const grab = (e: PointerEvent) => {
    const p = at(e), near = nodes.current.filter(n => Math.hypot(n.x - p.x, n.y - p.y) < 34)
    if (!near.length) return
    try { canvas.current!.setPointerCapture(e.pointerId) } catch { /* already released */ }
    hand.current = { ...p, from: p, held: near.map(n => ({ n, dx: n.x - p.x, dy: n.y - p.y })) }
  }
  const drag = (e: PointerEvent) => { const h = hand.current; if (!h) return; const p = at(e); h.x = p.x; h.y = p.y; if (Math.hypot(p.x - h.from.x, p.y - h.from.y) > canvas.current!.clientWidth * .24) release() }
  const letGo = (e: PointerEvent) => { const h = hand.current; hand.current = null; if (h && e.type === 'pointerup' && Math.hypot(h.x - h.from.x, h.y - h.from.y) < 6) release() }
  return <canvas ref={canvas} className="silk" aria-hidden="true" onMouseDown={e => e.preventDefault()} onPointerDown={grab} onPointerMove={drag} onPointerUp={letGo} onPointerCancel={letGo} />
}
