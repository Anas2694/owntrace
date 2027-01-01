import { useState } from 'react'
import TraceChat from './TraceChat.jsx'
import { TraceDock, TracePanelFrame } from './TraceDock.jsx'
import { useTrace } from './trace-context.js'

function TracePanel({ close }) {
  const { openFullScreen } = useTrace()
  const [historyOpen, setHistoryOpen] = useState(false)
  const actions = <><button type="button" onClick={() => setHistoryOpen(!historyOpen)} aria-expanded={historyOpen}>History</button><button type="button" onClick={openFullScreen}>Full screen</button></>
  return <TracePanelFrame close={close} actions={actions} onEscape={() => (historyOpen ? setHistoryOpen(false) : close())}><TraceChat historyOpen={historyOpen} closeHistory={() => setHistoryOpen(false)} /></TracePanelFrame>
}

function TraceLauncher() {
  const { panelOpen, setPanelOpen } = useTrace()
  return <TraceDock open={panelOpen} setOpen={setPanelOpen} label="Ask TRACE" panel={(close) => <TracePanel close={close} />} />
}

export default TraceLauncher
