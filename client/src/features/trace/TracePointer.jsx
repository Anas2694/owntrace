import { useEffect, useRef, useState } from 'react'

const waitForTargetMs = 15_000, settleMs = 450, glideMs = 600
const boxGap = 6, flagOffset = { x: 14, y: 21 }, edgeGap = 12, topRoom = 72
const arrow = 'M13.92 4.07c1.69.66 3.03 1.18 3.94 1.68.46.25.87.53 1.16.86.31.35.51.79.48 1.29-.03.51-.27.92-.62 1.23-.33.3-.77.53-1.25.74-.96.4-2.36.78-4.12 1.26-.56.15-.98.27-1.26.37-.26.1-.38.18-.47.27-.09.09-.17.21-.27.47-.1.28-.22.7-.37 1.26-.48 1.76-.86 3.16-1.26 4.12-.2.49-.44.93-.74 1.25-.32.35-.72.6-1.23.62-.51.03-.94-.17-1.29-.48-.33-.29-.61-.7-.86-1.16-.5-.91-1.02-2.25-1.68-3.94L1.66 7.76C.96 5.99.41 4.59.16 3.51-.09 2.44-.12 1.39.63.63 1.39-.12 2.44-.09 3.51.16c1.08.25 2.48.8 4.25 1.5l6.16 2.41Z'

const visibleMatch = (selector) => [...document.querySelectorAll(selector)].find((element) => element.getClientRects().length)
const clamp = (value, low, high) => Math.max(low, Math.min(value, high))

function freeRight() {
  const panel = document.querySelector('.trace-panel')
  return panel && window.innerWidth > 640 ? panel.getBoundingClientRect().left : window.innerWidth
}

function placeBeside(element, box, cursor) {
  const { left, top, width, height } = element.getBoundingClientRect()
  Object.assign(box.style, { transform: `translate(${left - boxGap}px, ${top - boxGap}px)`, width: `${width + boxGap * 2}px`, height: `${height + boxGap * 2}px` })
  const flag = cursor.querySelector('.trace-pointer-flag')
  const x = clamp(left + width * 0.6, edgeGap, freeRight() - flag.offsetWidth - flagOffset.x - edgeGap)
  const y = clamp(top + height - 4, topRoom, window.innerHeight - flag.offsetHeight - flagOffset.y - edgeGap)
  cursor.style.transform = `translate(${x}px, ${y}px)`
}

function bringIntoView(element) {
  const { height } = element.getBoundingClientRect()
  const room = window.innerHeight
  const top = height > room * 0.6 ? topRoom + 24 : (room - height) / 2
  window.scrollBy({ top: element.getBoundingClientRect().top - top, behavior: 'instant' })
}

function TracePointer({ look, doing, onMissing }) {
  const box = useRef(null), cursor = useRef(null)
  const [arrived, setArrived] = useState(false)

  useEffect(() => {
    let frame = 0, settle = 0, glide = 0
    const giveUp = setTimeout(() => { observer.disconnect(); onMissing?.() }, waitForTargetMs)
    const observer = new MutationObserver(search)
    function follow(element) {
      if (element.isConnected) placeBeside(element, box.current, cursor.current)
      frame = requestAnimationFrame(() => follow(element))
    }
    function search() {
      if (!visibleMatch(look)) return
      observer.disconnect(); clearTimeout(giveUp)
      settle = setTimeout(() => {
        const element = visibleMatch(look)
        if (!element) return
        bringIntoView(element)
        cursor.current.dataset.gliding = ''
        setArrived(true)
        follow(element)
        glide = setTimeout(() => { delete cursor.current?.dataset.gliding }, glideMs)
      }, settleMs)
    }
    observer.observe(document.body, { childList: true, subtree: true })
    search()
    return () => { observer.disconnect(); clearTimeout(giveUp); clearTimeout(settle); clearTimeout(glide); cancelAnimationFrame(frame); setArrived(false) }
  }, [look, onMissing])

  return <div className="trace-pointer" aria-hidden="true">
    <div className="trace-pointer-box" ref={box} data-on={arrived ? '' : undefined} />
    <div className="trace-pointer-cursor" ref={cursor} style={{ transform: 'translate(calc(100vw - 60px), calc(100vh - 60px))' }}>
      <svg className={arrived ? 'is-pressing' : ''} viewBox="-2.186 -0.256 18.514 22.277"><path transform="rotate(21.37)" d={arrow} /></svg>
      <span className="trace-pointer-flag"><strong>TRACE</strong><span data-on={arrived ? '' : undefined}>{doing}</span></span>
    </div>
  </div>
}

export default TracePointer
