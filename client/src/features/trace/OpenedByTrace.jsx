import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import TracePointer from './TracePointer.jsx'
import { openedTarget } from './trace-target.js'

function OpenedByTrace({ onMissingRecord }) {
  const location = useLocation()
  const [seenAt, setSeenAt] = useState(null)
  const target = openedTarget(location)
  useEffect(() => {
    if (!target) return undefined
    const dismiss = (event) => { if (!event.target.closest?.('.trace-ui')) setSeenAt(location.key) }
    window.addEventListener('pointerdown', dismiss)
    return () => window.removeEventListener('pointerdown', dismiss)
  }, [target, location.key])
  return target && seenAt !== location.key ? <TracePointer key={location.key} look={target.look} doing={target.doing} onMissing={target.isRecord ? onMissingRecord : undefined} /> : null
}

export default OpenedByTrace
