import { useEffect, useRef } from 'react'
import TraceComposer from './TraceComposer.jsx'
import TraceHistory from './TraceHistory.jsx'
import { TraceAnswer, TraceQuestion, TraceThinking } from './TraceMessage.jsx'
import { useTrace } from './trace-context.js'

const prompts = ['Show my subscriptions', 'Which accounts need attention?', 'What supports my privacy score?']
const details = { high: 'Detailed answer', medium: 'Standard answer', low: 'Brief answer' }

function TraceWelcome() {
  const { chat } = useTrace()
  return <div className="trace-welcome"><h2>Follow a question back to its source.</h2><p>TRACE reads your accounts, subscriptions and privacy records, and shows each one it used.</p><ol className="trace-stops">{prompts.map((prompt) => <li key={prompt}><button type="button" onClick={() => chat.send(prompt)}>{prompt}</button></li>)}</ol></div>
}

function TraceThread() {
  const { chat } = useTrace()
  const messages = chat.conversation?.messages || []
  if (chat.loading) return <p className="trace-note" role="status">Loading your conversation…</p>
  if (!messages.length && !chat.pending) return <TraceWelcome />
  return <div className="trace-thread" role="log" aria-label="Conversation with TRACE" aria-live="polite" aria-relevant="additions">
    {messages.map((message) => (message.role === 'assistant' ? <TraceAnswer key={message._id} message={message} /> : <TraceQuestion key={message._id} message={message} />))}
    {chat.pending ? <TraceQuestion message={{ content: chat.pending }} /> : null}
    {chat.streamText ? <TraceAnswer message={{ content: chat.streamText }} /> : null}
    {chat.busy ? <TraceThinking steps={chat.steps} /> : null}
  </div>
}

function TraceDetail() {
  const { chat } = useTrace()
  return <select className="trace-detail" value={chat.detail} onChange={(event) => chat.setDetail(event.target.value)} aria-label="Response detail">{Object.entries(details).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
}

function TraceChat({ historyOpen, closeHistory }) {
  const { chat } = useTrace()
  const scroll = useRef(null), input = useRef(null)
  const length = chat.conversation?.messages.length
  useEffect(() => { if (length || chat.pending) scroll.current?.scrollTo({ top: scroll.current.scrollHeight }) }, [length, chat.pending, chat.steps, chat.error])
  return <div className="trace-chat">
    <div className="trace-scroll" ref={scroll}>
      {historyOpen ? <TraceHistory close={closeHistory} /> : <TraceThread />}
      {chat.configured === false ? <p className="trace-note">TRACE’s {chat.providerLabel} connection is not configured yet. Your live workspace is available.</p> : null}
      {chat.error ? <p className="trace-error" role="alert">{chat.error}</p> : null}
    </div>
    <TraceComposer inputRef={input} tools={<TraceDetail />} foot={<><button type="button" onClick={chat.consent.review}>AI processing</button>{length ? <button type="button" disabled={chat.busy} onClick={chat.newChat}>New chat</button> : null}</>} />
  </div>
}

export default TraceChat
