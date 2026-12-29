import { loadImage } from '../studio/render'
import { findBackground } from './background'

/**
 * Turns one flat picture into a small 3D model with plain WebGL, so there is no 3D library to download.
 * The front is the real picture. The sides stretch its edge colours and the back is a plain panel,
 * because a single photo cannot know what they look like.
 */
export type ModelShape = 'none' | 'panel' | 'box' | 'cushion' | 'relief'
export type Pose = { yaw: number; pitch: number; roll: number; x: number; y: number; zoom: number }
export const restPose: Pose = { yaw: -.42, pitch: .16, roll: 0, x: 0, y: 0, zoom: 1 }

const vertex = `attribute vec3 p;attribute vec3 n;attribute vec3 t;uniform mat3 r;uniform vec4 v;uniform float a;varying vec3 N;varying vec3 T;
void main(){N=r*n;T=t;vec3 q=r*p;float w=3.4-q.z;float f=2.75;gl_Position=vec4((q.x*v.z+v.x*w/3.4)*f*min(1.,1./a),(q.y*v.z+v.y*w/3.4)*f*min(1.,a),-q.z*.2*w,w);}`
const fragment = `precision mediump float;varying vec3 N;varying vec3 T;uniform sampler2D s;uniform vec3 b;
void main(){vec4 c=T.z>1.5?vec4(b*.62,1.):texture2D(s,T.xy);if(T.z>.5&&T.z<1.5){if(c.a<.6)c.rgb=b;c.rgb*=.74;c.a=1.;}if(c.a<.5)discard;
vec3 n=normalize(N);float d=max(dot(n,normalize(vec3(-.4,.6,.9))),0.);float g=pow(max(dot(n,normalize(vec3(-.2,.35,1.))),0.),40.)*.16;gl_FragColor=vec4(c.rgb*(.55+.52*d)+g,1.);}`

type Mesh = { data: number[]; index: number[] }
const push = (m: Mesh, p: number[], n: number[], t: number[]) => { m.data.push(...p, ...n, ...t); return m.data.length / 9 - 1 }
const quad = (m: Mesh, a: number, b: number, c: number, d: number) => m.index.push(a, b, c, a, c, d)

/** `height(u, v)` is how far the surface rises at each point; `solid(u, v)` is false where the background was. */
function surface(m: Mesh, w: number, h: number, cells: number, height: (u: number, v: number) => number, back: boolean, solid: (u: number, v: number) => boolean) {
  const start = m.data.length / 9, side = back ? -1 : 1, e = 1 / cells
  for (let j = 0; j <= cells; j++) for (let i = 0; i <= cells; i++) {
    const u = i * e, v = j * e, z = height(u, v), dx = (height(Math.min(1, u + e), v) - height(Math.max(0, u - e), v)) / (2 * e * w * 2), dy = (height(u, Math.min(1, v + e)) - height(u, Math.max(0, v - e))) / (2 * e * h * 2), len = Math.hypot(dx, dy, 1)
    push(m, [(u * 2 - 1) * w, (1 - v * 2) * h, z * side], [-dx / len, dy / len, side / len], [u, v, back ? 2 : 0])
  }
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) if (solid((i + .5) * e, (j + .5) * e)) { const k = start + j * (cells + 1) + i; if (back) quad(m, k, k + 1, k + cells + 2, k + cells + 1); else quad(m, k, k + cells + 1, k + cells + 2, k + 1) }
}

/** Lifts the product off its background so only the product becomes 3D. */
function cutOut(image: HTMLImageElement, size: number) {
  const c = document.createElement('canvas'), k = Math.min(1, size / Math.max(image.naturalWidth || 400, image.naturalHeight || 480))
  c.width = Math.max(2, Math.round((image.naturalWidth || 400) * k)); c.height = Math.max(2, Math.round((image.naturalHeight || 480) * k))
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(image, 0, 0, c.width, c.height)
  const W = c.width, H = c.height, px = g.getImageData(0, 0, W, H), { clear, left, right, top, bottom } = findBackground(px.data, W, H)
  for (let i = 0; i < clear.length; i++) if (clear[i]) px.data[i * 4 + 3] = 0
  g.putImageData(px, 0, 0)
  const crop = document.createElement('canvas'); crop.width = right - left + 1; crop.height = bottom - top + 1; crop.getContext('2d')!.drawImage(c, -left, -top)
  return { canvas: crop, solid: (u: number, v: number) => !clear[Math.min(H - 1, top + Math.floor(v * crop.height)) * W + Math.min(W - 1, left + Math.floor(u * crop.width))] }
}

function build(shape: ModelShape, cut: ReturnType<typeof cutOut>, fine: boolean) {
  const ratio = cut.canvas.width / cut.canvas.height, w = ratio >= 1 ? .92 : .92 * ratio, h = ratio >= 1 ? .92 / ratio : .92
  const m: Mesh = { data: [], index: [] }, everywhere = () => true
  if (shape === 'cushion') {
    const puff = (u: number, v: number) => { const x = u * 2 - 1, y = v * 2 - 1; return .3 * Math.sqrt(Math.max(0, (1 - x ** 4) * (1 - y ** 4))) }
    surface(m, w, h, fine ? 36 : 20, puff, false, everywhere); surface(m, w, h, fine ? 36 : 20, puff, true, everywhere)
  } else if (shape === 'relief') {
    // Points deep inside the product rise most, which gives a softly rounded body.
    const n = fine ? 72 : 40, inside = new Float32Array((n + 1) ** 2)
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) inside[j * (n + 1) + i] = i > 0 && j > 0 && i < n && j < n && cut.solid(i / n, j / n) ? 1 : 0
    let soft = inside.slice()
    for (let pass = 0; pass < n / 5; pass++) { const next = soft.slice(); for (let j = 1; j < n; j++) for (let i = 1; i < n; i++) { const k = j * (n + 1) + i; next[k] = inside[k] * (soft[k - 1] + soft[k + 1] + soft[k - n - 1] + soft[k + n + 1]) / 4 } soft = next }
    const height = (u: number, v: number) => .3 * Math.sqrt(soft[Math.round(v * n) * (n + 1) + Math.round(u * n)])
    const solid = (u: number, v: number) => cut.solid(u, v)
    surface(m, w, h, n, height, false, solid); surface(m, w, h, n, height, true, solid)
  } else {
    const z = shape === 'box' ? Math.min(w, h) * .62 : .07
    surface(m, w, h, 1, () => z, false, everywhere); surface(m, w, h, 1, () => z, true, everywhere)
    const wall = (a: number[], b: number[], n: number[], ta: number[], tb: number[]) => { const i = push(m, [...a, z], n, [...ta, 1]); push(m, [...a, -z], n, [...ta, 1]); push(m, [...b, -z], n, [...tb, 1]); push(m, [...b, z], n, [...tb, 1]); quad(m, i, i + 1, i + 2, i + 3) }
    const q = .03
    wall([w, h], [w, -h], [1, 0, 0], [1 - q, q], [1 - q, 1 - q]); wall([-w, -h], [-w, h], [-1, 0, 0], [q, 1 - q], [q, q])
    wall([-w, h], [w, h], [0, 1, 0], [q, q], [1 - q, q]); wall([w, -h], [-w, -h], [0, -1, 0], [1 - q, 1 - q], [q, 1 - q])
  }
  return m
}

export async function createModel(canvas: HTMLCanvasElement, url: string, shape: ModelShape, fine: boolean) {
  // A separate address keeps the browser from reusing a copy it saved without cross-site permission.
  const image = await loadImage(/^https?:/.test(url) ? url + (url.includes('?') ? '&' : '?') + 'model=1' : url)
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true })
  if (!gl) throw new Error('This browser cannot show 3D views.')
  const cut = cutOut(image, fine ? 1024 : 512), mesh = build(shape, cut, fine), program = gl.createProgram()!
  for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(program, s) }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('This browser cannot show 3D views.')
  gl.useProgram(program)
  const vertices = gl.createBuffer(), indices = gl.createBuffer(), texture = gl.createTexture()
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.data), gl.STATIC_DRAW)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.index), gl.STATIC_DRAW)
  ;['p', 'n', 't'].forEach((name, i) => { const at = gl.getAttribLocation(program, name); if (at >= 0) { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 36, i * 12) } })
  gl.bindTexture(gl.TEXTURE_2D, texture)
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cut.canvas)
  gl.enable(gl.DEPTH_TEST)
  const u = (name: string) => gl.getUniformLocation(program, name), turn = u('r'), view = u('v'), aspect = u('a')
  // The back and any gaps take the product's average colour near its sides.
  const px = cut.canvas.getContext('2d')!.getImageData(0, 0, cut.canvas.width, cut.canvas.height), sum = [0, 0, 0]; let n = 0
  for (let i = 0; i < px.data.length; i += 4) { const x = (i / 4) % px.width; if (px.data[i + 3] > 200 && (x < px.width * .12 || x > px.width * .88)) { sum[0] += px.data[i]; sum[1] += px.data[i + 1]; sum[2] += px.data[i + 2]; n++ } }
  gl.uniform3f(u('b'), sum[0] / Math.max(1, n) / 255, sum[1] / Math.max(1, n) / 255, sum[2] / Math.max(1, n) / 255)
  return {
    draw(p: Pose) {
      const ratio = Math.min(devicePixelRatio, fine ? 1.75 : 1), W = Math.max(1, Math.round(canvas.clientWidth * ratio)), H = Math.max(1, Math.round(canvas.clientHeight * ratio))
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H }
      gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      const [cy, sy, cx, sx, cz, sz] = [Math.cos(p.yaw), Math.sin(p.yaw), Math.cos(p.pitch), Math.sin(p.pitch), Math.cos(p.roll), Math.sin(p.roll)]
      // Roll × pitch × yaw, stored column by column.
      gl.uniformMatrix3fv(turn, false, [cz * cy - sz * sx * sy, sz * cy + cz * sx * sy, -cx * sy, -sz * cx, cz * cx, sx, cz * sy + sz * sx * cy, sz * sy - cz * sx * cy, cx * cy])
      gl.uniform4f(view, p.x, p.y, p.zoom, 0); gl.uniform1f(aspect, W / H)
      gl.drawElements(gl.TRIANGLES, mesh.index.length, gl.UNSIGNED_SHORT, 0)
    },
    free() { gl.deleteBuffer(vertices); gl.deleteBuffer(indices); gl.deleteTexture(texture); gl.deleteProgram(program); gl.getExtension('WEBGL_lose_context')?.loseContext() },
  }
}
