import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { CaretLeftIcon, CaretRightIcon, PauseIcon, PlayIcon } from '@phosphor-icons/react'
import { isLite } from '../lib/motion'
import Wave from './Wave'

type Props = { onCreate: () => void; onShop: (category?: string) => void }

/** One product layer. `depth` is how far it drifts with the pointer; `order` is when it pops in. */
const Cut = ({ art, x, y, w, depth = 0, order = 0, turn = 0, sway, children }: { art?: string; x: number; y: number; w: number; depth?: number; order?: number; turn?: number; sway?: boolean; children?: ReactNode }) =>
  <div className="cut" style={{ left: x + '%', top: y + '%', width: w + '%', '--d': depth, '--o': order, '--r': turn + 'deg' } as CSSProperties}>
    <div className={sway ? 'cut-pop cut-sway' : 'cut-pop'}>{art && <img src={`/real/${art}.webp`} alt="" draggable={false} />}{children}</div>
  </div>

const BoxScene = () => <>
  <Cut art="jharokha" x={28} y={-2} w={40} depth={18} order={3} turn={-3} sway />
  <Cut art="print-cat" x={9} y={10} w={29} depth={26} order={4} turn={-13} sway />
  <Cut art="print-sea" x={63} y={8} w={29} depth={30} order={5} turn={12} sway />
  <Cut art="cushion" x={50} y={36} w={30} depth={12} order={2} turn={8} />
  <Cut art="mug" x={21} y={38} w={29} depth={12} order={2} turn={-7} />
  <Cut art="marigold" x={1} y={46} w={13} depth={46} order={6} sway />
  <Cut art="rose" x={87} y={44} w={12} depth={50} order={7} sway />
  <Cut art="box" x={19} y={56} w={62} depth={6} order={0} />
  <div className="cut box-lid" style={{ left: '15%', top: '40%', width: '66%' }}><img src="/real/lid.webp" alt="" draggable={false} /></div>
</>
const FrameScene = () => <>
  <Cut art="trio" x={-4} y={60} w={48} depth={30} order={3} turn={-4} />
  <Cut art="pet" x={64} y={24} w={32} depth={26} order={2} turn={4} />
  <Cut art="jharokha" x={20} y={2} w={58} depth={8} order={0} />
  <Cut art="marigold" x={7} y={14} w={17} depth={48} order={5} sway />
  <Cut art="rose" x={78} y={78} w={16} depth={54} order={6} sway />
  <Cut art="marigold" x={64} y={86} w={12} depth={40} order={7} sway />
</>
const FestiveScene = () => <>
  <div className="glow" />
  <Cut art="rakhi" x={36} y={0} w={60} depth={22} order={2} turn={2} />
  <Cut art="diwali" x={2} y={36} w={86} depth={10} order={0} />
  <Cut art="diya" x={64} y={74} w={30} depth={34} order={4}><span className="flame" /></Cut>
  <Cut art="marigold" x={4} y={82} w={18} depth={44} order={5} sway />
  <Cut art="rose" x={24} y={88} w={14} depth={48} order={6} sway />
  <Cut art="marigold" x={10} y={14} w={14} depth={40} order={7} sway />
</>

export default function Hero({ onCreate, onShop }: Props) {
  const [{ index, leaving }, setSlide] = useState({ index: 0, leaving: -1 })
  const [playing, setPlaying] = useState(() => !isLite())
  const [held, setHeld] = useState(false)
  const stage = useRef<HTMLElement>(null)
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const frame = useRef(0)
  const slides = [
    { tone: 'rani', title: 'A box full of the people they love', text: 'Pick the gifts, add your photos, and we pack it all in one box.', action: 'Start with a photo', run: onCreate, scene: <BoxScene /> },
    { tone: 'marigold', title: 'Put them in the jharokha', text: 'Drop a photo behind the frame, move it around, and see the finished print before you order.', action: 'Open the design studio', run: onCreate, scene: <FrameScene /> },
    { tone: 'night', title: 'Send the festival home', text: 'Rakhi boxes, diya hampers and a photo that makes them call you right away.', action: 'See gift boxes', run: () => onShop('Gift boxes'), scene: <FestiveScene /> },
  ]
  const go = (next: number) => setSlide(s => { const to = (next + 3) % 3; return to === s.index ? s : { index: to, leaving: s.index } })

  // The slide being covered keeps its gifts in place until it is hidden.
  useEffect(() => { if (leaving < 0) return; const id = window.setTimeout(() => setSlide(s => ({ ...s, leaving: -1 })), 1000); return () => window.clearTimeout(id) }, [index, leaving])
  useEffect(() => {
    if (!playing || held) return
    const id = window.setTimeout(() => { if (!document.hidden) setSlide(s => ({ index: (s.index + 1) % 3, leaving: s.index })) }, 6500)
    return () => window.clearTimeout(id)
  }, [index, playing, held])

  const drift = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || isLite() || !stage.current) return
    const box = stage.current.getBoundingClientRect(), x = (e.clientX - box.left) / box.width - .5, y = (e.clientY - box.top) / box.height - .5
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => { stage.current?.style.setProperty('--px', x.toFixed(3)); stage.current?.style.setProperty('--py', y.toFixed(3)) })
  }
  return <section ref={stage} className="hero" aria-roledescription="carousel" aria-label="Featured gifts" onPointerMove={drift}
    onPointerEnter={e => { if (e.pointerType === 'mouse') setHeld(true) }} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}
    onTouchStart={e => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }}
    onTouchEnd={e => { const s = swipe.current; if (!s) return; const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) go(index + (dx < 0 ? 1 : -1)) }}>
    <div className="toran" aria-hidden="true" />
    {slides.map((s, i) => <div key={s.tone} className={`slide slide-${s.tone}` + (i === index ? ' is-on' : i === leaving ? ' is-leaving' : '')} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}`} inert={i !== index}>
      <div className="slide-copy">{i === 0 ? <h1>{s.title}</h1> : <h2 className="h1">{s.title}</h2>}<p>{s.text}</p><button className="btn btn-paper" onClick={s.run}>{s.action}</button></div>
      <div className="scene" aria-hidden="true">{s.scene}</div>
    </div>)}
    <Wave color="#d5e9f6" back="#ffffff55" />
    <div className="hero-controls">
      <button className="icon-btn" aria-label="Previous slide" onClick={() => go(index - 1)}><CaretLeftIcon weight="bold" /></button>
      {slides.map((s, i) => <button key={s.tone} className={'hero-dot' + (i === index ? ' is-on' : '')} aria-label={'Show slide ' + (i + 1)} aria-current={i === index} onClick={() => go(i)} />)}
      <button className="icon-btn" aria-label="Next slide" onClick={() => go(index + 1)}><CaretRightIcon weight="bold" /></button>
      <button className="icon-btn" aria-label={playing ? 'Pause slides' : 'Play slides'} onClick={() => setPlaying(p => !p)}>{playing ? <PauseIcon weight="fill" /> : <PlayIcon weight="fill" />}</button>
    </div>
  </section>
}
