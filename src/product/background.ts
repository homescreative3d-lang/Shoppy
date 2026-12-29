/** Averages each point with its neighbours, so camera grain is not mistaken for detail. */
function calm(p: Uint8ClampedArray, W: number, H: number) {
  const out = p.slice()
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = (y * W + x) * 4, r = W * 4; for (let k = 0; k < 3; k++) { const j = i + k; out[j] = (p[j] * 2 + p[j - 4] + p[j + 4] + p[j - r] + p[j + r] + p[j - r - 4] + p[j + r + 4]) / 8 } }
  return out
}

/**
 * Finds a plain background by flooding in from the edges. It follows soft shadows and gradients
 * (each step may only change a little) but stops at the product's outline.
 */
export function findBackground(pixels: Uint8ClampedArray, W: number, H: number) {
  const d = calm(pixels, W, H)
  const clear = new Uint8Array(W * H), queue = new Int32Array(W * H), rim: number[] = []
  for (let x = 0; x < W; x += 2) rim.push(x, (H - 1) * W + x)
  for (let y = 0; y < H; y += 2) rim.push(y * W, y * W + W - 1)
  const middle = (k: number) => rim.map(i => d[i * 4 + k]).sort((a, b) => a - b)[rim.length >> 1]
  const ground = [middle(0), middle(1), middle(2)]
  const far = (i: number) => Math.abs(d[i * 4] - ground[0]) + Math.abs(d[i * 4 + 1] - ground[1]) + Math.abs(d[i * 4 + 2] - ground[2])
  // A shadow is the background's own colour, only darker, and it fades in softly.
  const lit = Math.max(1, ground[0] + ground[1] + ground[2])
  const shadow = (i: number) => { const k = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / lit; return k > .22 && k < 1.05 && Math.abs(d[i * 4] - ground[0] * k) + Math.abs(d[i * 4 + 1] - ground[1] * k) + Math.abs(d[i * 4 + 2] - ground[2] * k) < 26 }
  const seeThrough = (i: number) => d[i * 4 + 3] < 40
  let end = 0
  for (const i of rim) if (!clear[i] && (seeThrough(i) || far(i) < 90)) { clear[i] = 1; queue[end++] = i }
  const edge = rim.filter(i => clear[i]).length / rim.length
  for (let at = 0; at < end; at++) {
    const i = queue[at], x = i % W
    for (const n of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < W * (H - 1) ? i + W : -1]) {
      if (n < 0 || clear[n]) continue
      const step = Math.abs(d[n * 4] - d[i * 4]) + Math.abs(d[n * 4 + 1] - d[i * 4 + 1]) + Math.abs(d[n * 4 + 2] - d[i * 4 + 2]), away = far(n)
      if (seeThrough(n) || away < 40 || (step < 20 && away < 120) || (step < 26 && shadow(n))) { clear[n] = 1; queue[end++] = n }
    }
  }
  // Drop stray specks: keep only pieces that are a fair size next to the largest one.
  const piece = new Int32Array(W * H), sizes = [0]
  for (let start = 0; start < clear.length; start++) {
    if (clear[start] || piece[start]) continue
    const id = sizes.length; let size = 0, last = 0; queue[last++] = start; piece[start] = id
    while (size < last) { const i = queue[size++], x = i % W; for (const n of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (n >= 0 && n < clear.length && !clear[n] && !piece[n]) { piece[n] = id; queue[last++] = n } }
    sizes.push(size)
  }
  const largest = sizes.reduce((a, b) => Math.max(a, b), 0)
  for (let i = 0; i < clear.length; i++) if (!clear[i] && sizes[piece[i]] < largest * .03) clear[i] = 1
  let left = W, right = 0, top = H, bottom = 0, kept = 0
  for (let i = 0; i < clear.length; i++) if (!clear[i]) { const x = i % W, y = (i / W) | 0; kept++; if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y }
  // Believable only when most of the rim was plain and a sensible amount of product is left.
  const share = kept / (W * H), found = edge > .72 && share > .04 && share < .9
  return found ? { clear, found, ground, left, right, top, bottom } : { clear: new Uint8Array(W * H), found, ground, left: 0, right: W - 1, top: 0, bottom: H - 1 }
}
