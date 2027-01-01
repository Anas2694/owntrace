import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import TraceChat from './TraceChat.jsx'
import { useTrace } from './trace-context.js'

function TracePage() {
  const { chat: { openConversation } } = useTrace()
  const [historyOpen, setHistoryOpen] = useState(false)
  const [params] = useSearchParams(), navigate = useNavigate()
  const linkedChat = params.get('chat')
  useEffect(() => {
    if (!linkedChat) return
    openConversation(linkedChat)
    navigate('/trace', { replace: true })
  }, [linkedChat, navigate, openConversation])
  return <section className="trace-page" aria-label="TRACE assistant"><header><h1>TRACE</h1><button type="button" onClick={() => setHistoryOpen(!historyOpen)} aria-expanded={historyOpen}>History</button></header><TraceChat historyOpen={historyOpen} closeHistory={() => setHistoryOpen(false)} /></section>
}

export default TracePage
