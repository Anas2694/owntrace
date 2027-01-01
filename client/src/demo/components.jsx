import { useEffect, useRef } from 'react'
import { Link } from './prism-navigation.jsx'
import { HugeiconsIcon } from '@hugeicons/react'
import { icons } from './icons.js'
import { BrandIcon } from './brand-icons.jsx'

export function Icon({ name, size = 18 }) {
  return <HugeiconsIcon icon={icons[name] || icons.grid} size={size} strokeWidth={1.6} aria-hidden="true" />
}

export function DemoMark() {
  return <span className="dx-mark" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><circle cx="16" cy="16" r="12" stroke="#55d4f2" strokeWidth="1.6" /><circle cx="16" cy="16" r="3.2" fill="#b9f66b" /><circle cx="18" cy="4" r="2.7" fill="#55d4f2" /><circle cx="27" cy="21" r="2.7" fill="#55d4f2" /><circle cx="8" cy="26" r="2.7" fill="#b9f66b" /></svg></span>
}

export function ActionButton({ children, to, variant = 'secondary', className = '', ...props }) {
  const classes = `dx-button dx-button-${variant} ${className}`
  return to ? <Link className={classes} to={to} {...props}>{children}</Link> : <button type="button" className={classes} {...props}>{children}</button>
}

export function Tag({ children, tone = 'neutral' }) {
  return <span className={`dx-tag dx-tag-${tone}`}>{children}</span>
}

export function ServiceIcon({ account, small = false }) {
  return <span className={`dx-service-icon${small ? ' is-small' : ''}`} style={{ '--service-color': account.color }} aria-hidden="true"><BrandIcon name={account.name} /></span>
}

export function ProviderIcon({ provider, small = false }) {
  return <span className={`dx-provider-icon${small ? ' is-small' : ''}`} aria-hidden="true"><BrandIcon name={provider} /></span>
}

export function ScreenHeader({ kicker, title, description, actions }) {
  return <div className="dx-screen-header"><div>{kicker ? <p className="dx-kicker">{kicker}</p> : null}<h1>{title}</h1>{description ? <p className="dx-description">{description}</p> : null}</div>{actions ? <div className="dx-header-actions">{actions}</div> : null}</div>
}

export function SectionTitle({ title, description, to, link = 'View all' }) {
  return <div className="dx-section-title"><div><h2>{title}</h2>{description ? <p>{description}</p> : null}</div>{to ? <Link to={to}>{link}<Icon name="arrow" size={15} /></Link> : null}</div>
}

export function Modal({ title, children, onClose, wide = false }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog className={`dx-modal${wide ? ' is-wide' : ''}`} ref={ref} onCancel={onClose} aria-labelledby="dx-modal-title" onClick={event => { if (event.target === ref.current) { const rect = ref.current.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose() } }}>
    <div className="dx-modal-heading"><h2 id="dx-modal-title">{title}</h2><button type="button" aria-label="Close dialog" className="dx-icon-button" onClick={onClose}><Icon name="close" /></button></div>{children}
  </dialog>
}

export function EmptyResult({ title, description, onReset }) {
  return <div className="dx-empty"><Icon name="search" size={28} /><h3>{title}</h3><p>{description}</p>{onReset ? <ActionButton onClick={onReset}>Clear filters</ActionButton> : null}</div>
}
