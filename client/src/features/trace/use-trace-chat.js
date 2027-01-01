import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../../services/api.js'
import { advance } from './trace-steps.js'
import { sendTraceMessage } from './trace-stream.js'

const openChatKey = (userId) => `owntrace-trace-chat-${userId}`
const firstStep = 'Looking through your workspace…'
const messageOf = (error, fallback) => error.response?.data?.message || fallback
const wasCancelled = (error) => error.code === 'ERR_CANCELED' || error.name === 'AbortError'
const summaryOf = ({ id, title, updatedAt }) => ({ id, title, updatedAt })

function rememberedChat(userId) {
  try { return sessionStorage.getItem(openChatKey(userId)) } catch { return null }
}
function rememberChat(userId, id) {
  try {
    if (id) sessionStorage.setItem(openChatKey(userId), id)
    else sessionStorage.removeItem(openChatKey(userId))
  } catch { return }
}

function useTraceChat(userId, onAnswer) {
  const [conversation, setConversation] = useState(null)
  const [history, setHistory] = useState([])
  const [draft, setDraft] = useState('')
  const [detail, setDetail] = useState('high')
  const [error, setError] = useState('')
  const [configured, setConfigured] = useState(null)
  const [provider, setProvider] = useState(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [pending, setPending] = useState('')
  const [streamText, setStreamText] = useState('')
  const [steps, setSteps] = useState([])
  const [providerLabel, setProviderLabel] = useState('Inception')
  const [consentEnabled, setConsentEnabled] = useState(false)
  const [consentOpen, setConsentOpen] = useState(false)
  const [consentSaving, setConsentSaving] = useState(false)
  const request = useRef(null), reading = useRef(null), waitingQuestion = useRef('')

  const showConversation = useCallback((next) => {
    setConversation(next)
    rememberChat(userId, next?.id)
  }, [userId])

  const openConversation = useCallback(async (id) => {
    reading.current?.abort()
    const controller = new AbortController()
    reading.current = controller
    setLoading(true); setError(''); setConversation(null)
    try {
      const { data } = await api.get(`/trace/conversations/${encodeURIComponent(id)}`, { signal: controller.signal })
      showConversation(data.conversation)
    } catch (failure) {
      if (wasCancelled(failure)) return
      rememberChat(userId, null)
      setError(messageOf(failure, 'Conversation unavailable.'))
    } finally { if (!controller.signal.aborted) setLoading(false) }
  }, [showConversation, userId])

  useEffect(() => {
    const controller = new AbortController(), options = { signal: controller.signal }
    api.get('/trace/status', options).then(({ data }) => {
      setProvider(data.provider); setConfigured(data.configured); setConsentEnabled(data.consentEnabled); setProviderLabel(data.providerLabel)
    }).catch((failure) => { if (!wasCancelled(failure)) setConfigured(false) })
    api.get('/trace/conversations', options).then(({ data }) => setHistory(data.conversations)).catch((failure) => { if (!wasCancelled(failure)) setError('Conversation history could not load.') })
    const remembered = rememberedChat(userId)
    if (remembered && !reading.current) openConversation(remembered)
    return () => { controller.abort(); reading.current?.abort(); reading.current = null; request.current?.abort() }
  }, [openConversation, userId])

  const listFirst = (saved) => setHistory((items) => [summaryOf(saved), ...items.filter((item) => item.id !== saved.id)].slice(0, 50))

  function newChat() {
    if (busy) return
    reading.current?.abort()
    setLoading(false); showConversation(null); setPending(''); setDraft(''); setError('')
  }

  async function restoreSavedAnswer(conversationId, messageId) {
    try {
      const { data } = await api.get(`/trace/conversations/${conversationId}`)
      showConversation(data.conversation)
      const index = data.conversation.messages.findIndex((message) => message._id === messageId)
      const answered = index >= 0 && data.conversation.messages[index].status === 'completed' && data.conversation.messages[index + 1]?.role === 'assistant'
      if (answered) listFirst(data.conversation)
      return answered
    } catch { return false }
  }

  async function send(question = draft, consented = consentEnabled) {
    const text = question.trim()
    if (busy || loading || !text) return
    if (configured === false) { setError('TRACE is not configured yet.'); return }
    if (!consented) { waitingQuestion.current = text; setDraft(text); setConsentOpen(true); return }
    const controller = new AbortController()
    request.current = controller
    setBusy(true); setError(''); setPending(text); setDraft(''); setStreamText(''); setSteps([firstStep])
    let active = conversation, acceptedMessageId
    try {
      if (!active) {
        const { data } = await api.post('/trace/conversations', {}, { signal: controller.signal })
        active = data.conversation
        showConversation(active)
      }
      const last = active.messages.at(-1)
      const retries = last?.role === 'user' && ['failed', 'cancelled'].includes(last.status) && last.content === text
      const body = { content: text, responseDetail: detail, ...(retries ? { retryMessageId: last._id } : {}) }
      const { conversation: answered } = await sendTraceMessage(api.defaults.baseURL, active.id, body, controller.signal, (event, data) => {
        if (event === 'delta') setStreamText((previous) => previous + data.text)
        if (event !== 'status') return
        if (data.text) setSteps((previous) => advance(previous, data.text))
        if (data.messageId) acceptedMessageId = data.messageId
        if (data.resetText) setStreamText('')
      })
      showConversation(answered); setConfigured(true); listFirst(answered)
      onAnswer(answered.messages.at(-1))
    } catch (failure) {
      if (active && await restoreSavedAnswer(active.id, acceptedMessageId)) {
        setError('The stream was interrupted, but your completed answer was saved and has been restored.')
        return
      }
      setDraft(text)
      setError(wasCancelled(failure) ? 'Response stopped. Your question is ready to send again.' : messageOf(failure, 'TRACE could not respond. Try again.'))
      if (failure.response?.data?.code === 'TRACE_NOT_CONFIGURED') setConfigured(false)
    } finally {
      if (request.current === controller) { request.current = null; setBusy(false); setPending(''); setStreamText(''); setSteps([]) }
    }
  }

  async function saveConsent(enabled) {
    setConsentSaving(true)
    try {
      await api.put('/trace/consent', enabled ? { enabled, provider } : { enabled })
      setConsentEnabled(enabled); setConsentOpen(false)
      const question = waitingQuestion.current
      waitingQuestion.current = ''
      if (enabled && question) await send(question, true)
    } catch (failure) { setError(messageOf(failure, 'AI processing preference could not be saved.')) }
    finally { setConsentSaving(false) }
  }

  async function deleteConversation(id) {
    try {
      await api.delete(`/trace/conversations/${id}`)
      setHistory((items) => items.filter((item) => item.id !== id))
      if (conversation?.id === id) newChat()
    } catch (failure) { setError(messageOf(failure, 'Conversation could not be deleted.')) }
  }

  return {
    conversation, history, draft, setDraft, detail, setDetail, error, setError, configured, busy, loading, pending, streamText, steps, providerLabel,
    consent: { enabled: consentEnabled, open: consentOpen, saving: consentSaving, save: saveConsent, review: () => { waitingQuestion.current = ''; setConsentOpen(true) }, close: () => { waitingQuestion.current = ''; setConsentOpen(false) } },
    send, stop: () => request.current?.abort(), newChat, openConversation, deleteConversation,
  }
}

export default useTraceChat
