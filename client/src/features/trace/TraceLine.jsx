export default function TraceLine({ drawing = false }) {
  return <svg className={`trace-line${drawing ? ' is-drawing' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path pathLength="1" d="M3.500 5.500H16.500M10 5.500V13.500a5 5 0 0 0 5 5H18" /><circle cx="20" cy="18.500" r="1.900" fill="currentColor" stroke="none" /></svg>
}
