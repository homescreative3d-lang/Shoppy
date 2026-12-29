/** A soft curved edge that drifts sideways. Sits on the lower edge of its section. */
export default function Wave({ color, back }: { color: string; back?: string }) {
  const curve = (y: number, h: number) => `M0,${y}` + `c100,${-h} 200,${-h} 300,0s200,${h} 300,0`.repeat(4) + 'V121H0Z'
  return <div className="wave" aria-hidden="true">{back && <svg className="wave-back" viewBox="0 0 2400 120" preserveAspectRatio="none"><path d={curve(48, 52)} fill={back} /></svg>}
    <svg viewBox="0 0 2400 120" preserveAspectRatio="none"><path d={curve(72, 44)} fill={color} /></svg></div>
}
