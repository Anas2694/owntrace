import { useEffect, useRef, useState } from 'react'

const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition

function useDictation(onText, onError) {
  const session = useRef(null)
  const [listening, setListening] = useState(false)
  useEffect(() => () => session.current?.abort(), [])

  function toggle() {
    if (session.current) { session.current.stop(); return }
    const recognition = new Recognition()
    recognition.lang = navigator.language
    recognition.onresult = (event) => onText([...event.results].map((result) => result[0].transcript).join(' ').trim())
    recognition.onerror = (event) => { if (!['aborted', 'no-speech'].includes(event.error)) onError('Dictation is unavailable. Check microphone access, or type your question.') }
    recognition.onend = () => { session.current = null; setListening(false) }
    session.current = recognition
    recognition.start()
    setListening(true)
  }
  return { available: Boolean(Recognition), listening, toggle }
}

export default useDictation
