import { isLite } from '../lib/motion'

/**
 * Runs `draw` every frame while the element is on screen. Return false from `draw` to rest until `wake()`.
 * `settle` is called once if the site drops to lite mode, so nothing is left frozen half-way.
 */
export function whileVisible(el: Element, draw: (now: number) => boolean | void, settle?: () => void) {
  let frame = 0, seen = false
  const tick = (now: number) => { frame = 0; if (seen && !isLite() && draw(now) !== false) wake() }
  const wake = () => { if (seen && !isLite()) frame ||= requestAnimationFrame(tick) }
  // After a fast scroll several changes arrive together; only the latest one is true.
  const watch = new IntersectionObserver(changes => { seen = changes[changes.length - 1].isIntersecting; if (seen) wake(); else { cancelAnimationFrame(frame); frame = 0 } }, { rootMargin: '80px' })
  watch.observe(el)
  const mode = new MutationObserver(() => { if (isLite()) settle?.(); else wake() })
  mode.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] })
  return { wake, stop: () => { watch.disconnect(); mode.disconnect(); cancelAnimationFrame(frame) } }
}
export function fitCanvas(canvas: HTMLCanvasElement, sharpness = 1.5) {
  const ratio = Math.min(devicePixelRatio, sharpness), w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio)
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  return ratio
}
