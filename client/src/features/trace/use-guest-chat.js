import { useEffect, useRef, useState } from 'react'
import api from '../../services/api.js'

const contextLength = 8
const contextOf = (messages) => {
  const recent = messages.slice(-contextLength)
  return recent.map(({ role, content }) => ({ role, content }))
}

function useGuestChat(page, onAnswer) {
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useRef(null)
  useEffect(() => () => request.current?.abort(), [])

  async function send(question = draft) {
    const content = question.trim()
    if (busy || !content) return
    const asked = [...messages, { role: 'user', content }]
    const controller = new AbortController()
    request.current = controller
    setMessages(asked); setDraft(''); setError(''); setBusy(true)
    try {
      const { data } = await api.post('/trace-guest/messages', { messages: contextOf(asked), page }, { signal: controller.signal, timeout: 30_000 })
      setMessages([...asked, { role: 'assistant', content: data.reply, open: data.open }])
      onAnswer(data)
    } catch (failure) {
      setMessages(messages); setDraft(content)
      if (failure.code !== 'ERR_CANCELED') setError(failure.response?.data?.message || 'TRACE could not answer just now. You can still open the sample account.')
    } finally { setBusy(false) }
  }

  return { messages, draft, setDraft, busy, loading: false, error, setError, send, stop: () => request.current?.abort() }
}

export default useGuestChat
