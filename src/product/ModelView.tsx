import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ArrowClockwiseIcon, ArrowsOutCardinalIcon, ArrowCounterClockwiseIcon, CaretDownIcon, CaretLeftIcon, CaretRightIcon, CaretUpIcon, MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon, HouseSimpleIcon } from '@phosphor-icons/react'
import { isLite } from '../lib/motion'
import { errorText } from '../lib/store'
import { createModel, restPose, type ModelShape, type Pose } from './model'

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const tidy = (p: Pose): Pose => ({ ...p, pitch: clamp(p.pitch, -1.45, 1.45), zoom: clamp(p.zoom, .5, 3.5), x: clamp(p.x, -1, 1), y: clamp(p.y, -1, 1) })

/** Six ways to look at a product: turn, tilt, roll, slide across, slide up and down, move closer. */
export default function ModelView({ image, shape, name }: { image: string; shape: ModelShape; name: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const target = useRef<Pose>({ ...restPose })
  const wake = useRef<() => void>(() => undefined)
  const idle = useRef(!isLite())
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const [state, setState] = useState<'loading' | 'ready' | string>('loading')
  const [sliding, setSliding] = useState(false)

  useEffect(() => {
    let active = true, frame = 0, model: Awaited<ReturnType<typeof createModel>> | undefined
    const el = canvas.current!, now: Pose = { ...restPose, yaw: restPose.yaw - 1.2, zoom: .6 }
    target.current = { ...restPose }; idle.current = !isLite(); setState('loading')
    if (isLite()) Object.assign(now, restPose)
    const draw = () => {
      frame = 0; if (!model) return
      if (idle.current) target.current.yaw = restPose.yaw + Math.sin(performance.now() * .0007) * .75
      let rest = 0
      for (const k of Object.keys(now) as (keyof Pose)[]) { const step = (target.current[k] - now[k]) * (isLite() ? 1 : .16); now[k] += step; rest += Math.abs(step) }
      model.draw(now)
      if (idle.current || rest > .0008) ask()
    }
    const ask = () => { frame ||= requestAnimationFrame(draw) }
    wake.current = ask
    createModel(el, image, shape, !isLite()).then(m => { if (!active) { m.free(); return } model = m; setState('ready'); ask() }).catch(e => { if (active) setState(errorText(e, 'The 3D view could not be made from this picture.')) })
    const size = new ResizeObserver(ask); size.observe(el)
    const wheel = (e: WheelEvent) => { e.preventDefault(); nudge({ zoom: target.current.zoom * (Math.exp(-e.deltaY * .0016) - 1) }) }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => { active = false; cancelAnimationFrame(frame); size.disconnect(); el.removeEventListener('wheel', wheel); model?.free() }
  }, [image, shape])

  const nudge = (by: Partial<Pose>) => {
    idle.current = false
    const p = { ...target.current }; for (const k of Object.keys(by) as (keyof Pose)[]) p[k] += by[k]!
    target.current = tidy(p); wake.current()
  }
  const reset = () => { const turns = Math.round(target.current.yaw / (Math.PI * 2)) * Math.PI * 2; target.current = { ...restPose, yaw: restPose.yaw + turns }; wake.current() }
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const last = fingers.current.get(e.pointerId); if (!last) return
    const size = Math.min(e.currentTarget.clientWidth, e.currentTarget.clientHeight), before = [...fingers.current.values()]
    const dx = (e.clientX - last.x) / size, dy = (e.clientY - last.y) / size
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (before.length > 1) {
      const after = [...fingers.current.values()], line = (l: typeof before) => ({ gap: Math.hypot(l[1].x - l[0].x, l[1].y - l[0].y), angle: Math.atan2(l[1].y - l[0].y, l[1].x - l[0].x) }), a = line(before), b = line(after)
      let twist = b.angle - a.angle; if (Math.abs(twist) > Math.PI) twist -= Math.sign(twist) * Math.PI * 2
      nudge({ zoom: target.current.zoom * (b.gap / Math.max(1, a.gap) - 1), roll: -twist, x: dx * .6, y: -dy * .6 })
    } else if (sliding || e.shiftKey || e.buttons === 2) nudge({ x: dx * 1.2, y: -dy * 1.2 })
    else nudge({ yaw: dx * 4.2, pitch: dy * 3 })
  }
  const drop = (e: PointerEvent) => { fingers.current.delete(e.pointerId) }
  const keys = (e: KeyboardEvent) => {
    const slide = e.shiftKey, by = ({ ArrowLeft: slide ? { x: -.08 } : { yaw: -.2 }, ArrowRight: slide ? { x: .08 } : { yaw: .2 }, ArrowUp: slide ? { y: .08 } : { pitch: -.15 }, ArrowDown: slide ? { y: -.08 } : { pitch: .15 }, '+': { zoom: .2 }, '=': { zoom: .2 }, '-': { zoom: -.2 }, '[': { roll: .15 }, ']': { roll: -.15 } } as Record<string, Partial<Pose>>)[e.key]
    if (by) { e.preventDefault(); nudge(by) } else if (e.key === '0') reset()
  }
  const tools: [string, typeof CaretLeftIcon, Partial<Pose>][] = [['Turn left', CaretLeftIcon, { yaw: -.5 }], ['Turn right', CaretRightIcon, { yaw: .5 }], ['Tilt back', CaretUpIcon, { pitch: -.3 }], ['Tilt forward', CaretDownIcon, { pitch: .3 }], ['Roll left', ArrowCounterClockwiseIcon, { roll: .26 }], ['Roll right', ArrowClockwiseIcon, { roll: -.26 }], ['Closer', MagnifyingGlassPlusIcon, { zoom: .35 }], ['Further', MagnifyingGlassMinusIcon, { zoom: -.35 }]]
  return <div className="model"><div className="model-stage"><div className="model-shadow" aria-hidden="true" />
    <canvas key={image + shape} ref={canvas} tabIndex={0} role="img" aria-label={`3D view of ${name}. Arrow keys turn it, Shift with arrows slides it, plus and minus zoom, square brackets roll.`} onKeyDown={keys} onContextMenu={e => e.preventDefault()}
      onPointerDown={e => { try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* already released */ } fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); idle.current = false }} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} onDoubleClick={reset} />
    {state === 'loading' && <p className="model-note" role="status">Building the 3D view</p>}{state !== 'loading' && state !== 'ready' && <p className="model-note" role="alert">{state}</p>}</div>
    {state === 'ready' && <div className="model-tools">{tools.map(([label, Icon, by]) => <button key={label} className="icon-btn" aria-label={label} title={label} onClick={() => nudge(by)}><Icon weight="bold" /></button>)}<button className="icon-btn" aria-label="Slide instead of turn" title="Slide" aria-pressed={sliding} onClick={() => setSliding(s => !s)}><ArrowsOutCardinalIcon weight="bold" /></button><button className="icon-btn" aria-label="Reset view" title="Reset" onClick={reset}><HouseSimpleIcon weight="bold" /></button></div>}
    <p className="hint">Drag to turn, pinch to zoom, twist to roll. Made from one photo, so the back and sides are a guide.</p></div>
}
