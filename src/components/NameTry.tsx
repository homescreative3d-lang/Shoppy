import { useState } from 'react'
import '@fontsource/kalam/700.css'
import { isLite } from '../lib/motion'
import PetalName from '../effects/PetalName'
import Silk from '../effects/Silk'
import Wave from './Wave'

const pieces = [
  { id: 'mug', label: 'Mug', art: 'mug-plain', x: .36, y: .5, width: .5, size: .2 },
  { id: 'cushion', label: 'Cushion', art: 'cushion-plain', x: .5, y: .42, width: .5, size: .17 },
  { id: 'box', label: 'Gift box', art: 'gift', x: .5, y: .66, width: .4, size: .13 },
] as const
const inks = [['Rani', '#C9155B'], ['Peacock', '#0A6C74'], ['Plum', '#34123F']] as const
const faces = [['Poster', "'Rozha One'"], ['Painted', "'Yatra One'"], ['Handwritten', "Kalam"]] as const

/** Type a name and watch it land on a gift. */
export default function NameTry({ onCreate }: { onCreate: () => void }) {
  const [name, setName] = useState('Anu')
  const [piece, setPiece] = useState<typeof pieces[number]>(pieces[0])
  const [ink, setInk] = useState<string>(inks[0][1])
  const [face, setFace] = useState<string>(faces[0][1])
  const [cover, setCover] = useState<'on' | 'falling' | 'off'>(() => isLite() ? 'off' : 'on')
  const [petals] = useState(() => !isLite())
  const uncover = () => setCover(c => c === 'on' ? 'falling' : c)
  const [shape, setShape] = useState({ w: 520, h: 480 })
  const size = Math.min(piece.size, piece.width / Math.max(1, [...name].length * .56)) * shape.w
  return <section className="name-try" id="try"><div className="wave-top"><Wave color="#fff" /></div>{petals && <div className="wrap"><PetalName name={name.trim() || 'Shoppy'} font={face} /></div>}<div className="wrap name-try-grid" onFocus={e => { if (e.target.matches('input, .chip, .swatch')) uncover() }}>
    <div className="name-try-box"><div className="name-try-stage" key={piece.id}><img src={`/real/${piece.art}.webp`} alt="" onLoad={e => setShape({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} /><svg className={piece.id === 'box' ? '' : 'on-surface'} viewBox={`0 0 ${shape.w} ${shape.h}`} role="img" aria-label={`${piece.label} with the name ${name}`}>
      {piece.id === 'box' && <g><rect x={shape.w * .27} y={shape.h * .56} width={shape.w * .46} height={shape.h * .2} rx="8" fill="#2a102855" transform="translate(3 6)" /><rect x={shape.w * .27} y={shape.h * .56} width={shape.w * .46} height={shape.h * .2} rx="8" fill="#faf4e8" /><rect x={shape.w * .285} y={shape.h * .575} width={shape.w * .43} height={shape.h * .17} rx="5" fill="none" stroke="#b98f45" strokeWidth="2" /></g>}
      <text key={name + face} className="name-ink" x={shape.w * piece.x} y={shape.h * piece.y} textAnchor="middle" dominantBaseline="middle" fontSize={size} style={{ fontFamily: `${face}, Mukta, sans-serif`, fill: ink }}>{name}</text></svg></div>{cover !== 'off' && <><Silk dropped={cover === 'falling'} onPulled={uncover} onGone={() => setCover('off')} />{cover === 'on' && <button className="btn btn-paper silk-hint" onClick={uncover}>Pull the silk away</button>}</>}</div>
    <div><h2>Whose name goes on it?</h2><p>Type in English or हिन्दी and see it on the gift.</p>
      <label className="field">Name<input maxLength={12} value={name} onChange={e => setName(e.target.value)} /></label>
      <fieldset className="choices"><legend>Gift</legend>{pieces.map(p => <button key={p.id} className="chip" aria-pressed={piece.id === p.id} onClick={() => setPiece(p)}>{p.label}</button>)}</fieldset>
      <fieldset className="choices"><legend>Lettering</legend>{faces.map(([label, value]) => <button key={value} className="chip" style={{ fontFamily: `${value}, Mukta` }} aria-pressed={face === value} onClick={() => setFace(value)}>{label}</button>)}</fieldset>
      <fieldset className="choices"><legend>Ink</legend>{inks.map(([label, value]) => <button key={value} className="swatch" style={{ background: value }} aria-label={label} aria-pressed={ink === value} onClick={() => setInk(value)} />)}</fieldset>
      <button className="btn btn-main" onClick={onCreate}>Add a photo too</button></div>
  </div><Wave color="#fff" back="#ffffff80" /></section>
}
