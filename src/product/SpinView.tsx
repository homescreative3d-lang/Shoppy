import { useEffect, useState, useRef } from 'react'
import { isLite } from '../lib/motion'
import type { Picture } from '../lib/api'

/** Real photos taken around the product. Dragging sideways steps through them. */
export default function SpinView({ pictures, name }: { pictures: Picture[]; name: string }) {
  const frames = [...pictures].sort((a, b) => a.angle! - b.angle!)
  const [turn, setTurn] = useState(frames[0].angle!)
  const from = useRef<number | null>(null)
  const touched = useRef(false)
  useEffect(() => { frames.forEach(f => { new Image().src = f.url }) }, [pictures])
  const angle = ((turn % 360) + 360) % 360, gap = (a: number) => Math.min(Math.abs(a - angle), 360 - Math.abs(a - angle))
  const at = frames.reduce((best, f, i) => gap(f.angle!) < gap(frames[best].angle!) ? i : best, 0)
  // A short turn on opening shows that the product can be moved.
  useEffect(() => {
    if (isLite() || frames.length < 8) return
    let step = 0; const id = window.setInterval(() => { if (touched.current || ++step > frames.length) { window.clearInterval(id); return } setTurn(frames[0].angle! + step * 360 / frames.length) }, 110)
    return () => window.clearInterval(id)
  }, [pictures])
  return <div className="spin"><div className="spin-stage" onPointerDown={e => { touched.current = true; from.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={e => { if (from.current == null) return; const dx = e.clientX - from.current; from.current = e.clientX; setTurn(t => t - dx * .7) }} onPointerUp={() => { from.current = null }} onPointerCancel={() => { from.current = null }}>
    {frames.map((f, i) => <img key={f.url} src={f.url} alt={i === at ? `${name}, ${f.label || f.angle + ' degrees'}` : ''} aria-hidden={i !== at} className={i === at ? 'is-on' : ''} draggable={false} />)}</div>
    <label className="slider"><span>Turn it round<output>{Math.round(angle)}°</output></span><input type="range" min={0} max={359} value={Math.round(angle)} onChange={e => { touched.current = true; setTurn(Number(e.target.value)) }} /></label></div>
}
