import { useEffect, useRef } from 'react'
import { useTrace } from './trace-context.js'

function TraceConsent() {
  const { chat: { consent, providerLabel } } = useTrace()
  const dialog = useRef(null)
  useEffect(() => {
    if (consent.open && !dialog.current.open) dialog.current.showModal()
    if (!consent.open && dialog.current.open) dialog.current.close()
  }, [consent.open])
  return <dialog className="trace-consent" ref={dialog} onCancel={consent.close} aria-labelledby="trace-consent-title">
    <h2 id="trace-consent-title">Your workspace, with {providerLabel}</h2>
    <p>TRACE uses {providerLabel}. Your question and recent conversation context go to the conversation provider for answers. When needed, TRACE retrieves minimized derived records from your OwnTrace workspace; it does not send raw email bodies, attachments, mailbox credentials or connection tokens.</p>
    <p>AI provider processing and retention depend on the deployment configuration; this does not promise zero retention.</p>
    <p>Your chats and source references are saved privately in OwnTrace. You can disable future AI processing here and delete saved chats from History.</p>
    <div>{consent.enabled ? <button type="button" disabled={consent.saving} onClick={() => consent.save(false)}>Disable AI processing</button> : <button type="button" disabled={consent.saving} onClick={() => consent.save(true)}>{consent.saving ? 'Saving…' : `Enable TRACE with ${providerLabel}`}</button>}<button type="button" disabled={consent.saving} onClick={consent.close}>{consent.enabled ? 'Close' : 'Not now'}</button></div>
  </dialog>
}

export default TraceConsent
