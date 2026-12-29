import { useEffect, useRef, useState } from 'react'
import { isLite } from '../lib/motion'
import Wave from './Wave'

type Item = { art: string; size: number; out: number; x: number; y: number; turn: number }
/** `out` is when the piece leaves the box; x and y are where it hovers, as a share of the stage from its centre. */
const items: Item[] = [
  { art: 'jharokha', size: .25, out: .2, x: 0, y: -.13, turn: 2 },
  { art: 'print-cat', size: .2, out: .27, x: -.29, y: -.1, turn: -12 },
  { art: 'print-sea', size: .2, out: .34, x: .29, y: -.1, turn: 11 },
  { art: 'mug', size: .23, out: .44, x: -.36, y: .16, turn: -8 },
  { art: 'cushion', size: .24, out: .5, x: .36, y: .16, turn: 7 },
  { art: 'diya', size: .16, out: .55, x: -.19, y: .1, turn: -5 },
  { art: 'print-hills', size: .13, out: .58, x: .2, y: .06, turn: 9 },
  { art: 'rose', size: .1, out: .4, x: -.44, y: -.02, turn: 50 },
  { art: 'marigold', size: .11, out: .47, x: .45, y: -.01, turn: -70 },
]
const lines = [[0, 'It starts as an empty box'], [.2, 'In go the people they love'], [.43, 'Then a little bit of home'], [.88, 'Now pick yours']] as const
/** Outline of a cusped arch, centred on 0,0, two units tall. */
const arch = [[-.62, 1], [-.62, -.02], [-.58, -.2], [-.44, -.34], [-.42, -.5], [-.26, -.62], [-.2, -.78], [-.06, -.86], [0, -1], [.06, -.86], [.2, -.78], [.26, -.62], [.42, -.5], [.44, -.34], [.58, -.2], [.62, -.02], [.62, 1]]
const part = (p: number, from: number, length: number) => { const t = Math.max(0, Math.min(1, (p - from) / length)); return t * t * (3 - 2 * t) }

/** A gift box that opens as you scroll. One write per frame, transforms only. */
export default function Story({ onSkip }: { onSkip: () => void }) {
  const [still] = useState(isLite)
  const section = useRef<HTMLElement>(null)
  const [line, setLine] = useState(still ? 2 : 0)
  useEffect(() => {
    const root = section.current; if (!root) return
    const stage = root.querySelector<HTMLElement>('.story-stage')!, pieces = [...root.querySelectorAll<HTMLElement>('.story-item')]
    const lid = root.querySelector<HTMLElement>('.story-lid')!, box = root.querySelector<HTMLElement>('.story-box')!
    const [dusk, night, lights, scene, trim, door] = ['.sky-dusk', '.sky-night', '.haveli-lights', '.story-scene', '.portal-trim', '.portal'].map(q => root.querySelector<HTMLElement>(q)!)
    let frame = 0
    const draw = () => {
      frame = 0
      const w = Math.min(stage.clientWidth, 900), h = stage.clientHeight, unit = Math.min(w, h * .95), run = root.offsetHeight - h
      const p = still ? .72 : Math.max(0, Math.min(1, -(root.getBoundingClientRect().top - 60) / Math.max(1, run)))
      const open = part(p, .06, .16), end = part(p, .74, .26)
      const dark = part(p, .44, .18)
      dusk.style.opacity = String(part(p, .18, .22)); night.style.opacity = String(dark); lights.style.opacity = String(part(p, .52, .12))
      // The arch opens and the whole scene rushes past: you walk through it into the shop.
      scene.style.transform = `scale(${1 + end * .9})`
      const reach = Math.max(stage.clientWidth, h) * 2.1 * end * end, cut = (grow: number) => end <= 0 ? 'inset(50%)' : `polygon(${arch.map(([x, y]) => `calc(50% + ${(x * grow).toFixed(1)}px) calc(56% + ${(y * grow).toFixed(1)}px)`).join(',')})`
      trim.style.clipPath = cut(reach * 1.09 + 10 * Math.min(1, end * 20)); door.style.clipPath = cut(reach)
      root.querySelector('h2')!.style.opacity = String(1 - part(end, .1, .1) + part(end, .55, .15))
      root.classList.toggle('is-night', p > .27 && end < .34)
      pieces.forEach((el, i) => {
        const it = items[i], t = part(p, it.out, .17), lift = Math.sin(t * Math.PI) * -.16
        // Leaving the box, then hovering around it.
        const x = it.x * w * t
        const y = (.16 * (1 - t) + (it.y + lift) * t) * h
        const size = .25 + .75 * t
        el.style.transform = `translate(-50%,-50%) translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${(it.turn * t + (1 - t) * 40).toFixed(1)}deg) scale(${size.toFixed(3)})`
        el.style.width = it.size * unit + 'px'
        el.style.opacity = t > 0 ? '1' : '0'
      })
      box.style.width = unit * .36 + 'px'; lid.style.width = unit * .4 + 'px'
      box.style.transform = `translate(-50%,0) scale(${1 + .04 * Math.sin(open * Math.PI)},${1 - .06 * Math.sin(open * Math.PI)})`
      lid.style.zIndex = open < .3 ? '1' : ''  // on the box while closed, behind it once open
      lid.style.transform = `translate(-50%,-61%) translate3d(${-unit * .34 * open}px,${unit * (.3 * open - .34 * Math.sin(open * Math.PI))}px,0) rotate(${-74 * open}deg)`
      if (!still) setLine(lines.reduce((n, [from], i) => p >= from ? i : n, 0))
    }
    const ask = () => { frame ||= requestAnimationFrame(draw) }
    draw()
    addEventListener('resize', ask)
    if (still) return () => { removeEventListener('resize', ask); cancelAnimationFrame(frame) }
    // Listen to scrolling only while the box is near the screen.
    const watch = new IntersectionObserver(changes => { if (changes[changes.length - 1].isIntersecting) { addEventListener('scroll', ask, { passive: true }); ask() } else removeEventListener('scroll', ask) }, { rootMargin: '20%' })
    watch.observe(root)
    return () => { watch.disconnect(); removeEventListener('scroll', ask); removeEventListener('resize', ask); cancelAnimationFrame(frame) }
  }, [still])
  return <section ref={section} className={'story' + (still ? ' is-still' : '')} aria-label="What goes in the box"><div className="story-stage">
    <div className="sky sky-dusk" /><div className="sky sky-night" /><div className="haveli" aria-hidden="true"><img src="/cutouts/haveli.svg" alt="" /><img className="haveli-lights" src="/cutouts/haveli-lights.svg" alt="" /></div>
    <h2 key={line}>{lines[line][1]}</h2>
    <div className="story-scene" aria-hidden="true"><img className="story-lid" src="/real/lid.webp" alt="" />{items.map(i => <div key={i.art} className="story-item"><img src={`/real/${i.art}.webp`} alt="" /></div>)}<img className="story-box" src="/real/box.webp" alt="" /></div>
    <div className="portal-trim" /><div className="portal" />
    <button className="btn btn-paper story-skip" onClick={onSkip}>See the gifts</button>
    <Wave color="#fff" back="#ffffff80" />
  </div></section>
}
