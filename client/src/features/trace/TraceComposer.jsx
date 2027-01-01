import TraceKitIcon from './TraceKitIcon.jsx'

function TraceComposer({ draft, setDraft, send, busy, stop, inputRef, onOpenWorkspace, onResponseDetail, disabled }) {
  function submit(event) {
    event.preventDefault()
    if (!busy && !disabled && draft.trim()) send()
  }

  return (
    <form className="trace-composer" onSubmit={submit}>
      <textarea id="trace-message" aria-label="Ask about your OwnTrace workspace"
        ref={inputRef} value={draft} disabled={disabled} maxLength={8000} rows={2}
        placeholder={disabled ? 'Chat unavailable' : 'Ask about your accounts, orders or subscriptions'}
        onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event)
        }} />
      <div className="trace-composer-bottom">
        <button type="button" className="trace-open-workspace" onClick={onOpenWorkspace}>Workspace</button>
        <select aria-label="Answer detail" defaultValue="high" disabled={disabled || busy}
          onChange={event => onResponseDetail(event.target.value)}>
          <option value="low">Brief</option>
          <option value="medium">Standard</option>
          <option value="high">Detailed</option>
        </select>
        {busy ? (
          <button type="button" className="trace-send" aria-label="Stop response" onClick={stop}><TraceKitIcon name="square" /></button>
        ) : (
          <button type="submit" className="trace-send" aria-label="Send question" disabled={disabled || !draft.trim()}><TraceKitIcon name="arrow-up" /></button>
        )}
      </div>
    </form>
  )
}
export default TraceComposer
