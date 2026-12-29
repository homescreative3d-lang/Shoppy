import { useId } from 'react'

const petals = 'M50,3C60,3 63,13 69,16.500C75.500,13 85.500,13.500 88,23C90,31 84.500,36 84.500,42.500C92,46 98,52 95,61C92,69 83.500,69.500 79,74.500C80,82.500 76,92 66.500,92.500C58.500,93 55,86 50,83.500C45,86 41.500,93 33.500,92.500C24,92 20,82.500 21,74.500C16.500,69.500 8,69 5,61C2,52 8,46 15.500,42.500C15.500,36 10,31 12,23C14.500,13.500 24.500,13 31,16.500C37,13 40,3 50,3Z'
const ribbon = 'M65,33C61,22 38,21 36,34C34,49 66,43 64,59C62,72 39,71 35,60'

/** A ribbon tied into an S, sealed on a marigold bloom. */
export default function Logo({ onClick }: { onClick?: () => void }) {
  const id = useId()
  return <a className="logo" href="#" onClick={onClick} aria-label="Shoppy home"><svg viewBox="0 0 100 96" aria-hidden="true">
    <defs><linearGradient id={id + 'a'} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#FFB01F" /><stop offset=".42" stopColor="#E0296F" /><stop offset="1" stopColor="#7A1458" /></linearGradient>
      <linearGradient id={id + 'b'} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#FFF" /><stop offset="1" stopColor="#FFE0B0" /></linearGradient></defs>
    <path className="logo-bloom" d={petals} fill={`url(#${id}a)`} />
    <path className="logo-shade" d={ribbon} pathLength="1" transform="translate(2 3)" /><path className="logo-ribbon" d={ribbon} pathLength="1" stroke={`url(#${id}b)`} />
  </svg><span>Shoppy</span></a>
}
