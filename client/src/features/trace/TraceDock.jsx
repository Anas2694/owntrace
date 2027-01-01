import { useEffect, useRef } from 'react'
import TraceIcon from './TraceIcon.jsx'
import TraceLine from './TraceLine.jsx'

function TraceDock({ open, setOpen, label, panel }) {
  const button = useRef(null)
  return <>
    <button type="button" ref={button} className={`trace-fab${open ? ' is-open' : ''}`} aria-expanded={open} aria-controls="trace-panel" aria-label={open ? 'Close TRACE' : label} onClick={() => setOpen(!open)}>{open ? <TraceIcon name="close" /> : <TraceLine />}</button>
    {open ? panel(() => { setOpen(false); button.current?.focus() }) : null}
  </>
}

function TracePanelFrame({ actions, onEscape, close, children }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onEscape() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onEscape])
  return <aside className="trace-panel" id="trace-panel" role="dialog" aria-label="TRACE assistant">
    <header><strong><TraceLine drawing />TRACE</strong>{actions}<button type="button" className="trace-round" aria-label="Close" onClick={close}>×</button></header>
    {children}
  </aside>
}

export { TraceDock, TracePanelFrame }
