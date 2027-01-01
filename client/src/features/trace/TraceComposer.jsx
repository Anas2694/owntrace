import { useEffect } from 'react'
import TraceIcon from './TraceIcon.jsx'
import { useTrace } from './trace-context.js'
import useDictation from './use-dictation.js'

function TraceComposer({ inputRef, maxLength = 8000, tools, foot }) {
  const { chat } = useTrace()
  const { draft, setDraft, busy, loading, send, stop, setError } = chat
  const dictation = useDictation(setDraft, setError)
  useEffect(() => { if (!busy && !loading) inputRef.current?.focus({ preventScroll: true }) }, [busy, loading, inputRef])
  useEffect(() => {
    const input = inputRef.current
    input.style.height = 'auto'
    input.style.height = `${input.scrollHeight}px`
  }, [draft, inputRef])

  const submit = (event) => { event.preventDefault(); send() }
  const submitOnEnter = (event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event) }
  const focusField = (event) => { if (!event.target.closest('button, select, label')) inputRef.current.focus() }
  return <form className="trace-composer" onSubmit={submit}>
    <div className="trace-write" onClick={focusField}>
      <textarea ref={inputRef} rows={2} value={draft} maxLength={maxLength} placeholder={dictation.listening ? 'Listening…' : 'Ask TRACE'} aria-label="Ask TRACE" onChange={(event) => setDraft(event.target.value)} onKeyDown={submitOnEnter} />
      <div className="trace-tools">
        <div>{tools}</div>
        <div>
          {dictation.available ? <button type="button" className={`trace-tool${dictation.listening ? ' is-listening' : ''}`} onClick={dictation.toggle} aria-pressed={dictation.listening} aria-label="Dictate message" title="Dictate message"><TraceIcon name="mic" /></button> : null}
          {busy ? <button type="button" className="trace-send" onClick={stop} aria-label="Stop response"><TraceIcon name="stop" /></button> : <button type="submit" className="trace-send" disabled={loading || !draft.trim()} aria-label="Send question"><TraceIcon name="send" /></button>}
        </div>
      </div>
    </div>
    <div className="trace-foot">{foot}</div>
  </form>
}

export default TraceComposer
