import { flushSync } from 'react-dom'

/**
 * One switch decides how much the site moves: <html data-motion="rich|lite">.
 * "lite" is used for reduced-motion, data-saver and low-memory phones, and is also
 * switched on if the first second of animation runs slowly.
 */
type DeviceHints = Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
const root = document.documentElement
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')

const weakDevice = () => {
  const n = navigator as DeviceHints
  return Boolean(n.connection?.saveData) || (n.deviceMemory ?? 8) <= 2 || (n.hardwareConcurrency ?? 8) <= 2
}
export const isLite = () => root.dataset.motion === 'lite'

export function startMotion() {
  const apply = () => { root.dataset.motion = reduced.matches || weakDevice() ? 'lite' : 'rich' }
  apply()
  reduced.addEventListener('change', apply)
  if (isLite()) return
  // Measure real frame times once the first paint has settled.
  window.setTimeout(() => {
    const times: number[] = []
    let last = performance.now()
    const tick = (now: number) => {
      times.push(now - last); last = now
      if (times.length < 50) { requestAnimationFrame(tick); return }
      const typical = times.sort((a, b) => a - b)[25]
      if (typical > 34 && !document.hidden) root.dataset.motion = 'lite'
    }
    requestAnimationFrame(tick)
  }, 2500)
}

/** Effects live in a popover so they stay above any open dialog. */
const layer = () => {
  let el = document.getElementById('fx')
  if (!el) { el = document.createElement('div'); el.id = 'fx'; el.setAttribute('popover', 'manual'); el.setAttribute('aria-hidden', 'true'); document.body.append(el) }
  try { el.hidePopover() } catch { /* was not open */ }
  try { el.showPopover() } catch { /* older browsers: drawn in place */ }
  return el
}

const piece = (html: string, x: number, y: number, size: number) => {
  const el = document.createElement('div')
  el.className = 'fx-piece'
  el.innerHTML = html
  el.style.cssText = `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px`
  layer().append(el)
  return el
}
const cutout = (name: string) => `<img src="/real/${name}.webp" alt="">`

/** Petals thrown outwards from a point: used for saving a gift and for a placed order. */
export function burst(x: number, y: number, count = 10, spread = 90) {
  if (isLite()) return
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * .5
    const far = spread * (.6 + Math.random() * .7)
    const el = piece(cutout(['marigold', 'rose'][i % 2]), x, y, 14 + Math.random() * 14)
    el.animate([
      { transform: 'translate(0,0) scale(.2) rotate(0)', opacity: 1 },
      { transform: `translate(${Math.cos(angle) * far}px,${Math.sin(angle) * far}px) scale(1) rotate(${Math.random() * 300}deg)`, opacity: 1, offset: .55 },
      { transform: `translate(${Math.cos(angle) * far * 1.15}px,${Math.sin(angle) * far + spread}px) scale(.7) rotate(${Math.random() * 600}deg)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.2,.8,.3,1)' }).onfinish = () => el.remove()
  }
}
/** Marigold and rose petals drifting down the whole screen. */
export function petals(count = 26) {
  if (isLite()) return
  for (let i = 0; i < count; i++) {
    const size = 14 + Math.random() * 20, el = piece(cutout(['marigold', 'rose'][i % 2]), Math.random() * innerWidth, -40, size)
    const drift = (Math.random() - .5) * 160, turn = Math.random() * 540
    el.animate([{ transform: 'translate(0,0)' }, { transform: `translate(${drift}px,${innerHeight * .5}px) rotate(${turn / 2}deg)` }, { transform: `translate(${drift * .3}px,${innerHeight + 90}px) rotate(${turn}deg)` }],
      { duration: 2600 + Math.random() * 1800, delay: Math.random() * 1400, easing: 'cubic-bezier(.4,.1,.7,1)', fill: 'backwards' }).onfinish = () => el.remove()
  }
}

/** The finished design folds in half, drops into a box, and the box goes to the bag. */
export async function wrapGift(design: string) {
  if (isLite()) { flyToBag(design); return }
  const picture = new Image(); picture.src = design
  await picture.decode().catch(() => undefined)
  const w = Math.min(280, innerWidth * .62), fit = Math.min(w / (picture.naturalWidth || 1), w * 1.1 / (picture.naturalHeight || 1)), stage = piece('<img class="wrap-lid" src="/real/lid.webp" alt=""><div class="wrap-card"><i></i><i></i></div><img class="wrap-box" src="/real/box.webp" alt="">', innerWidth / 2, innerHeight / 2, w)
  stage.classList.add('wrap-stage')
  const [lid, card, box] = [...stage.children] as HTMLElement[], [top, bottom] = [...card.children] as HTMLElement[]
  for (const half of [top, bottom]) half.style.backgroundImage = `url("${design}")`
  card.style.cssText = `width:${picture.naturalWidth * fit}px;height:${picture.naturalHeight * fit}px`
  const late = { fill: 'both', easing: 'cubic-bezier(.3,.8,.3,1)' } as const
  stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 })
  top.animate([{ transform: 'rotateX(0)' }, { transform: 'rotateX(-178deg)' }], { ...late, duration: 420, delay: 380 })
  box.animate([{ transform: 'translateY(60vh)' }, { transform: 'none' }], { ...late, duration: 480, delay: 260 })
  card.animate([{ transform: 'translate(-50%,-72%)' }, { transform: 'translate(-50%,-92%) scale(.6)', offset: .4 }, { transform: 'translate(-50%,-36%) scale(.45)', opacity: 1, offset: .95 }, { transform: 'translate(-50%,-34%) scale(.45)', opacity: 0 }], { ...late, duration: 560, delay: 760 })
  await lid.animate([{ transform: 'translate(-60%,-190%) rotate(-50deg)', opacity: 0 }, { transform: 'translate(-20%,-120%) rotate(-20deg)', opacity: 1, offset: .4 }, { transform: 'none', opacity: 1 }], { ...late, duration: 460, delay: 1180 }).finished
  const bag = [...document.querySelectorAll<HTMLElement>('[data-bag]')].find(el => el.offsetParent !== null)?.getBoundingClientRect()
  if (bag) await stage.animate([{ transform: 'none' }, { transform: 'scale(1.08)', offset: .2 }, { transform: `translate(${bag.left + bag.width / 2 - innerWidth / 2}px,${bag.top + bag.height / 2 - innerHeight / 2}px) scale(.1) rotate(14deg)` }], { duration: 560, easing: 'cubic-bezier(.5,.1,.6,1)' }).finished
  stage.remove()
}

/** A tapped picture grows into the next view. Browsers without view transitions simply switch. */
export function morph(update: () => void, picture: () => HTMLElement | null | undefined, direction: 'open' | 'close') {
  if (isLite() || !document.startViewTransition) { update(); return }
  const from = direction === 'open' ? picture() : null
  if (from) from.style.setProperty('view-transition-name', 'gift')
  root.dataset.morph = direction
  let to: HTMLElement | null | undefined
  const run = document.startViewTransition(() => {
    from?.style.removeProperty('view-transition-name')
    flushSync(update)
    if (direction === 'close') { to = picture(); to?.style.setProperty('view-transition-name', 'gift') }
  })
  run.finished.catch(() => undefined).finally(() => { to?.style.removeProperty('view-transition-name'); delete root.dataset.morph })
}

/** The gift's picture arcs into the bag button. */
export function flyToBag(image: string, from?: DOMRect) {
  const bag = [...document.querySelectorAll<HTMLElement>('[data-bag]')].find(el => el.offsetParent !== null)
  if (!bag) return
  const to = bag.getBoundingClientRect()
  bag.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.3) rotate(-10deg)' }, { transform: 'scale(1)' }], { duration: 380, delay: isLite() ? 0 : 560 })
  if (isLite() || !from) return
  const x = from.left + from.width / 2, y = from.top + from.height / 2
  const el = piece(`<img src="${encodeURI(image)}" alt="">`, x, y, 110)
  el.classList.add('fx-photo')
  const dx = to.left + to.width / 2 - x, dy = to.top + to.height / 2 - y
  el.animate([
    { transform: 'translate(0,0) scale(1)' },
    { transform: `translate(${dx * .45}px,${dy * .5 - 90}px) scale(.75) rotate(-14deg)`, offset: .45 },
    { transform: `translate(${dx}px,${dy}px) scale(.12) rotate(18deg)` },
  ], { duration: 640, easing: 'cubic-bezier(.5,.1,.6,1)' }).onfinish = () => el.remove()
}
