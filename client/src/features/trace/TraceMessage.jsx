import { useState } from 'react'
import TraceIcon from './TraceIcon.jsx'
import TraceText from './TraceText.jsx'
import { useTrace } from './trace-context.js'
import { sourceAction } from './trace-navigation.js'
import { retrievalSteps } from './trace-steps.js'

const timeOf = (value) => (value ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '')

function CopyButton({ message }) {
  const { chat } = useTrace()
  const [copied, setCopied] = useState(false)
  async function copy() {
    try { await navigator.clipboard.writeText(message.content); setCopied(true); setTimeout(() => setCopied(false), 1800) }
    catch { chat.setError('Copy unavailable. Select the message text to copy it.') }
  }
  return <button type="button" className="trace-copy" onClick={copy} aria-label={copied ? 'Message copied' : `Copy ${message.role} message`} title={copied ? 'Copied' : 'Copy message'}><TraceIcon name={copied ? 'check' : 'copy'} /></button>
}

function RetrievalSteps({ message }) {
  const steps = retrievalSteps(message)
  return steps.length ? <ol className="trace-steps" aria-label="Records TRACE read">{steps.map((step) => <li key={step.request}><span className="trace-step-name">{step.name}</span><time dateTime={step.retrievedAt}>{timeOf(step.retrievedAt)}</time><code>{step.request}</code></li>)}</ol> : null
}

function Sources({ message }) {
  const { openAction } = useTrace()
  return message.sources?.length ? <div className="trace-sources" aria-label="Supporting OwnTrace sources"><span>Sources</span><ol>{message.sources.map((source, index) => <li key={index}><button type="button" onClick={() => openAction(sourceAction(source, message))}><b>{index + 1}</b><span>{source.label}</span><i aria-hidden="true">↗</i></button></li>)}</ol></div> : null
}

function TraceAnswer({ message }) {
  const { openAction } = useTrace()
  return <article className="trace-turn is-assistant" aria-label="TRACE"><div className="trace-answer"><RetrievalSteps message={message} /><div className="trace-text"><TraceText content={message.content} /></div>{message.actions?.map((action, index) => <button type="button" className="trace-chip" key={index} onClick={() => openAction(action)}>Open live view ↗</button>)}<Sources message={message} />{message._id ? <CopyButton message={message} /> : null}</div></article>
}

function TraceQuestion({ message }) {
  const unfinished = ['failed', 'cancelled'].includes(message.status)
  return <article className="trace-turn is-user" aria-label="You"><div className="trace-question">{message.content}</div>{unfinished ? <small>Response {message.status}. Send again to retry.</small> : null}</article>
}

function TraceThinking({ steps }) {
  return <div className="trace-turn is-assistant" role="status"><ul className="trace-thinking">{steps.map((step, index) => <li key={step} className={index === steps.length - 1 ? 'is-active' : 'is-done'}>{step}</li>)}</ul></div>
}

export { TraceAnswer, TraceQuestion, TraceThinking }
