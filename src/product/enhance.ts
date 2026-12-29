import { shrinkPhoto, toBlob } from '../studio/render'
import { findBackground } from './background'

export type Backdrop = 'keep' | 'white' | 'blush' | 'sky' | 'marigold'
export type Recipe = { light: boolean; sharp: number; backdrop: Backdrop }
export const bestRecipe: Recipe = { light: true, sharp: 50, backdrop: 'white' }
export type Report = { plain: boolean; small: boolean; soft: boolean; dark: boolean }
const drops: Record<Exclude<Backdrop, 'keep'>, [string, string]> = { white: ['#ffffff', '#f1edf4'], blush: ['#fff0f4', '#fbd3df'], sky: ['#eef7fc', '#c9e2f2'], marigold: ['#fff4d8', '#ffd583'] }
const WIDTH = 1200, HEIGHT = 1440

const percentile = (counts: Uint32Array, total: number, share: number) => { let sum = 0; for (let v = 0; v < 256; v++) { sum += counts[v]; if (sum >= total * share) return v } return 255 }

/** Gentle on purpose: the picture must still show the colour the customer will receive. */
function fixLight(d: Uint8ClampedArray, wall: number[] | null) {
  const grey = new Uint32Array(256), sums = [0, 0, 0]; let bright = 0, n = 0
  for (let i = 0; i < d.length; i += 16) { const l = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8; grey[l]++; n++; if (l > 150 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 46) { sums[0] += d[i]; sums[1] += d[i + 1]; sums[2] += d[i + 2]; bright++ } }
  const low = Math.min(38, percentile(grey, n, .006)), high = Math.max(190, percentile(grey, n, .994)), half = percentile(grey, n, .5)
  // Near-white areas say what "neutral" is. Failing that, a pale plain wall is used, at part strength.
  const even = (sums[0] + sums[1] + sums[2]) / 3, wallEven = wall ? (wall[0] + wall[1] + wall[2]) / 3 : 0
  const gain = sums.map((s, k) => bright > n * .03 ? Math.max(.9, Math.min(1.12, even / Math.max(1, s))) : wall ? Math.max(.88, Math.min(1.2, 1 + (wallEven / Math.max(1, wall[k]) - 1) * .6)) : 1)
  const lifted = Math.max(.05, Math.min(.95, (half - low) / (high - low))), gamma = Math.max(.72, Math.min(1.12, Math.log(.5) / Math.log(lifted)))
  const curves = gain.map(g => Uint8ClampedArray.from({ length: 256 }, (_, v) => 255 * Math.pow(Math.max(0, Math.min(1, (v * g - low) / (high - low))), gamma)))
  for (let i = 0; i < d.length; i += 4) { const r = curves[0][d[i]], g = curves[1][d[i + 1]], b = curves[2][d[i + 2]], l = r * .3 + g * .59 + b * .11; d[i] = l + (r - l) * 1.02; d[i + 1] = l + (g - l) * 1.02; d[i + 2] = l + (b - l) * 1.02 }
}
function sharpen(d: Uint8ClampedArray, W: number, H: number, amount: number) {
  const from = d.slice()
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = (y * W + x) * 4; for (let k = 0; k < 3; k++) { const j = i + k, blur = (from[j - 4] + from[j + 4] + from[j - W * 4] + from[j + W * 4]) / 4, edge = from[j] - blur; if (Math.abs(edge) > 3) d[j] = from[j] + edge * amount } }
}
function inspect(d: Uint8ClampedArray, W: number, H: number) {
  let sum = 0, square = 0, n = 0, light = 0
  for (let y = 2; y < H - 2; y += 2) for (let x = 2; x < W - 2; x += 2) { const at = (i: number) => d[i * 4 + 1], i = y * W + x, v = at(i) * 4 - at(i - 1) - at(i + 1) - at(i - W) - at(i + W); sum += v; square += v * v; light += at(i); n++ }
  return { soft: square / n - (sum / n) ** 2 < 28, dark: light / n < 62 }
}

export async function openPhoto(file: Blob) {
  const { canvas, width, height } = await shrinkPhoto(file, 1600)
  const px = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height), found = findBackground(px.data, canvas.width, canvas.height)
  const report: Report = { plain: found.found, small: Math.max(width, height) < 900, ...inspect(px.data, canvas.width, canvas.height) }
  return { canvas, found, report }
}

/** Makes a clean 5:6 shop picture from an ordinary photo. Runs on the admin's device; nothing is sent elsewhere. */
export function improve({ canvas, found }: Awaited<ReturnType<typeof openPhoto>>, recipe: Recipe) {
  const W = canvas.width, H = canvas.height, work = document.createElement('canvas'); work.width = W; work.height = H
  const g = work.getContext('2d', { willReadFrequently: true })!; g.drawImage(canvas, 0, 0)
  const px = g.getImageData(0, 0, W, H)
  const tint = Math.max(...found.ground) - Math.min(...found.ground)
  if (recipe.light) fixLight(px.data, found.found && tint < 80 ? found.ground : null)
  if (recipe.sharp) sharpen(px.data, W, H, recipe.sharp / 100 * 1.1)
  const cut = found.found && recipe.backdrop !== 'keep'
  if (cut) for (let i = 0; i < found.clear.length; i++) {
    // Soften the outline by one pixel so it does not look cut with scissors.
    if (found.clear[i]) px.data[i * 4 + 3] = 0
    else { const x = i % W; let open = 0; if (x > 0) open += found.clear[i - 1]; if (x < W - 1) open += found.clear[i + 1]; if (i >= W) open += found.clear[i - W]; if (i < W * (H - 1)) open += found.clear[i + W]; if (open) px.data[i * 4 + 3] = 255 - open * 60 }
  }
  g.putImageData(px, 0, 0)
  const out = document.createElement('canvas'); out.width = WIDTH; out.height = HEIGHT
  const o = out.getContext('2d')!; o.imageSmoothingQuality = 'high'
  if (cut) {
    const [from, to] = drops[recipe.backdrop as Exclude<Backdrop, 'keep'>], wash = o.createRadialGradient(WIDTH / 2, HEIGHT * .42, 60, WIDTH / 2, HEIGHT * .5, HEIGHT * .75)
    wash.addColorStop(0, from); wash.addColorStop(1, to); o.fillStyle = wash; o.fillRect(0, 0, WIDTH, HEIGHT)
    const w = found.right - found.left + 1, h = found.bottom - found.top + 1, k = Math.min(WIDTH * .8 / w, HEIGHT * .76 / h), x = (WIDTH - w * k) / 2, y = (HEIGHT - h * k) / 2
    o.save(); o.translate(WIDTH / 2, y + h * k); o.scale(1, .1); const shade = o.createRadialGradient(0, 0, 0, 0, 0, w * k * .56); shade.addColorStop(0, '#34123f66'); shade.addColorStop(1, '#34123f00'); o.fillStyle = shade; o.fillRect(-WIDTH, -WIDTH, WIDTH * 2, WIDTH * 2); o.restore()
    o.drawImage(work, found.left, found.top, w, h, x, y, w * k, h * k)
  } else {
    const cover = Math.max(WIDTH / W, HEIGHT / H), fit = Math.min(WIDTH / W, HEIGHT / H)
    // Close to the right shape: fill it. Otherwise keep the whole photo on a soft version of itself.
    if (fit / cover > .8) o.drawImage(work, (WIDTH - W * cover) / 2, (HEIGHT - H * cover) / 2, W * cover, H * cover)
    else {
      const tiny = document.createElement('canvas'); tiny.width = 20; tiny.height = 24; tiny.getContext('2d')!.drawImage(work, 0, 0, 20, 24); o.drawImage(tiny, -60, -60, WIDTH + 120, HEIGHT + 120)
      o.drawImage(work, (WIDTH - W * fit) / 2, (HEIGHT - H * fit) / 2, W * fit, H * fit)
    }
  }
  return out
}
export async function pictureFile(canvas: HTMLCanvasElement, name = 'product') {
  const blob = await toBlob(canvas, 'image/jpeg', .9); if (!blob) throw new Error('This picture could not be prepared.')
  return new File([blob], name + '.jpg', { type: 'image/jpeg' })
}
