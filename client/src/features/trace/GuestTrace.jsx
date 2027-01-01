import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import OpenedByTrace from './OpenedByTrace.jsx'
import { TraceDock, TracePanelFrame } from './TraceDock.jsx'
import TraceComposer from './TraceComposer.jsx'
import { TraceThinking } from './TraceMessage.jsx'
import TraceText from './TraceText.jsx'
import { TraceContext } from './trace-context.js'
import { isGuestPath } from './guest-paths.js'
import useGuestChat from './use-guest-chat.js'
import './trace.css'

const isSamplePath = (path) => path.startsWith('/demo')
const panelFitsBesidePage = () => window.matchMedia('(min-width: 641px)').matches

function GuestWelcome({ open, ask }) {
  return <div className="trace-welcome"><h2>What TRACE can do</h2><p>Open pages for you, show a sample account and explain how OwnTrace works. After you sign in, it finds your accounts, subscriptions and orders, and shows the records behind each answer.</p><ol className="trace-stops"><li><button type="button" onClick={() => open('/demo')}>Show me the sample account</button></li><li><button type="button" onClick={() => open('/login')}>Take me to sign in</button></li><li><button type="button" onClick={() => open('/register')}>Create an account</button></li><li><button type="button" onClick={() => ask('What can OwnTrace see in my email?')}>What can OwnTrace see in my email?</button></li></ol></div>
}

function GuestThread({ messages, busy, open }) {
  return <div className="trace-thread" role="log" aria-label="Conversation with TRACE" aria-live="polite">
    {messages.map((message, index) => (message.role === 'user'
      ? <article className="trace-turn is-user" aria-label="You" key={index}><div className="trace-question">{message.content}</div></article>
      : <article className="trace-turn is-assistant" aria-label="TRACE" key={index}><div className="trace-text"><TraceText content={message.content} /></div>{message.open ? <button type="button" className="trace-chip" onClick={() => open(message.open)}>Open this page</button> : null}</article>))}
    {busy ? <TraceThinking steps={['Finding the right page…']} /> : null}
  </div>
}

function GuestAssistant() {
  const navigate = useNavigate(), { pathname } = useLocation()
  const [panelOpen, setPanelOpen] = useState(false)
  const input = useRef(null), scroll = useRef(null)

  function open(path) { navigate(path, { state: { openedByTrace: true } }); setPanelOpen(isSamplePath(path) && panelFitsBesidePage()) }
  const chat = useGuestChat(pathname, (answer) => {
    if (answer.open && panelFitsBesidePage()) open(answer.open)
  })
  const { messages, busy, error } = chat
  useEffect(() => { if (messages.length) scroll.current?.scrollTo({ top: scroll.current.scrollHeight }) }, [messages, busy, error])

  return <TraceContext value={{ chat }}><OpenedByTrace /><TraceDock open={panelOpen} setOpen={setPanelOpen} label="Ask TRACE about OwnTrace" panel={(close) => <TracePanelFrame close={close} onEscape={close}>
    <div className="trace-chat"><div className="trace-scroll" ref={scroll}>{messages.length ? <GuestThread messages={messages} busy={busy} open={open} /> : <GuestWelcome open={open} ask={chat.send} />}{error ? <p className="trace-error" role="alert">{error}</p> : null}</div>
      <TraceComposer inputRef={input} maxLength={500} foot={<p>Keep passwords and personal details out of this chat.</p>} /></div>
  </TracePanelFrame>} /></TraceContext>
}

function GuestTrace() {
  const { pathname } = useLocation()
  return isGuestPath(pathname) ? <div className="trace-ui"><GuestAssistant /></div> : null
}

export default GuestTrace
