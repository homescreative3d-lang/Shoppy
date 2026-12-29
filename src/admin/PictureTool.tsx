import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { CheckCircleIcon, WarningIcon } from '@phosphor-icons/react'
import { bestRecipe, improve, openPhoto, pictureFile, type Backdrop, type Recipe } from '../product/enhance'
import { errorText } from '../lib/store'
import { Dialog } from '../components/ui'

const backdrops: [Backdrop, string, string][] = [['white', 'Studio white', '#fff'], ['blush', 'Blush', '#fbd3df'], ['sky', 'Sky', '#c9e2f2'], ['marigold', 'Marigold', '#ffd583'], ['keep', 'Keep original', '']]

/** Before-and-after check for one uploaded photo. */
export default function PictureTool({ file, more, busy, onUse, onSkip }: { file: File; more: number; busy: boolean; onUse: (file: File, all: Recipe | null) => void; onSkip: () => void }) {
  const [photo, setPhoto] = useState<Awaited<ReturnType<typeof openPhoto>> | null>(null)
  const [recipe, setRecipe] = useState<Recipe>(bestRecipe)
  const [split, setSplit] = useState(50)
  const [problem, setProblem] = useState('')
  const [before, setBefore] = useState('')
  const view = useRef<HTMLCanvasElement>(null)
  const result = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    let active = true; const url = URL.createObjectURL(file); setBefore(url); setPhoto(null); setProblem('')
    openPhoto(file).then(p => { if (active) { setPhoto(p); setRecipe(r => ({ ...r, backdrop: p.report.plain ? r.backdrop === 'keep' ? 'white' : r.backdrop : 'keep' })) } }).catch(e => { if (active) setProblem(errorText(e, 'This picture could not be opened.')) })
    return () => { active = false; URL.revokeObjectURL(url) }
  }, [file])
  useEffect(() => {
    if (!photo) return
    const id = window.setTimeout(() => { const made = improve(photo, recipe), el = view.current; result.current = made; if (el) { el.width = made.width / 2; el.height = made.height / 2; el.getContext('2d')!.drawImage(made, 0, 0, el.width, el.height) } }, 30)
    return () => window.clearTimeout(id)
  }, [photo, recipe])
  const use = async (all: boolean) => { if (!result.current) return; try { onUse(await pictureFile(result.current), all ? recipe : null) } catch (e) { setProblem(errorText(e, 'This picture could not be prepared.')) } }
  const r = photo?.report
  return <Dialog label="Improve picture" variant="wide" onClose={onSkip}><h2>Improve this picture</h2><div className="improve">
    <div><div className="compare" style={{ '--split': split + '%' } as CSSProperties}><img src={before} alt="Before" /><canvas ref={view} aria-label="After" /><i /><span>Before</span><span>After</span><input type="range" aria-label="Compare before and after" min={0} max={100} value={split} onChange={e => setSplit(Number(e.target.value))} /></div>{!photo && !problem && <p role="status">Improving the picture</p>}</div>
    <div className="stack">
      {problem && <p className="warn" role="alert"><WarningIcon weight="fill" />{problem}</p>}
      {r && <ul className="checks"><li className={r.plain ? 'is-ok' : ''}>{r.plain ? <><CheckCircleIcon weight="fill" />Plain background found, so it can be replaced</> : <><WarningIcon weight="fill" />Busy background. For a studio look, retake it against a plain wall or sheet</>}</li>
        {r.small && <li><WarningIcon weight="fill" />Small photo. It may look soft when zoomed</li>}{r.soft && <li><WarningIcon weight="fill" />Looks out of focus. Sharpening helps a little, a new photo helps more</li>}{r.dark && <li><WarningIcon weight="fill" />Dark photo. Daylight near a window works best</li>}</ul>}
      <fieldset className="choices"><legend>Background</legend>{backdrops.map(([id, label, colour]) => <button key={id} className="chip" aria-pressed={recipe.backdrop === id} disabled={id !== 'keep' && !r?.plain} onClick={() => setRecipe({ ...recipe, backdrop: id })}>{colour && <span className="dot" style={{ background: colour }} />}{label}</button>)}</fieldset>
      <label className="check"><input type="checkbox" checked={recipe.light} onChange={e => setRecipe({ ...recipe, light: e.target.checked })} />Balance light and colour</label>
      <label className="slider"><span>Sharpness<output>{recipe.sharp}%</output></span><input type="range" min={0} max={100} value={recipe.sharp} onChange={e => setRecipe({ ...recipe, sharp: Number(e.target.value) })} /></label>
      <p className="hint">Check that the colour still matches the real product.</p>
      <button className="btn btn-main" disabled={!photo || busy} onClick={() => void use(false)}>{busy ? 'Uploading' : 'Use this picture'}</button>
      {more > 0 && <button className="btn btn-soft" disabled={!photo || busy} onClick={() => void use(true)}>Do the same for the other {more}</button>}
      <button className="btn btn-quiet" disabled={busy} onClick={onSkip}>Skip this one</button></div></div></Dialog>
}
