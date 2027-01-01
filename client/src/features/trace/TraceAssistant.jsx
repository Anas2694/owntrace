import { useCallback, useState } from 'react'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import api from '../../services/api.js'
import { canAccessAuthenticatedRoute } from '../auth/auth-navigation.js'
import useAuth from '../auth/useAuth.js'
import TraceConsent from './TraceConsent.jsx'
import OpenedByTrace from './OpenedByTrace.jsx'
import TraceLauncher from './TraceLauncher.jsx'
import { TraceContext } from './trace-context.js'
import { actionDestination, savedLinkDestination } from './trace-navigation.js'
import useTraceChat from './use-trace-chat.js'
import './trace.css'

const panelFitsBesidePage = () => window.matchMedia('(min-width: 641px)').matches

function TraceWorkspace({ userId }) {
  const location = useLocation(), navigate = useNavigate()
  const [panelOpen, setPanelOpen] = useState(false)

  function show(action) {
    const path = actionDestination(action)
    if (!path) throw new Error('Unsupported view')
    navigate(path, { state: { openedByTrace: true } })
    setPanelOpen(path !== '/trace' && panelFitsBesidePage())
  }
  const chat = useTraceChat(userId, (answer) => {
    const action = answer?.actions?.at(-1)
    if (action && action.type !== 'close_preview' && actionDestination(action) && panelFitsBesidePage()) show(action)
  })
  const { setError } = chat
  const reportMissingRecord = useCallback(() => setError('The requested item is no longer visible. Refresh the view or select another source.'), [setError])

  async function openAction(action) {
    const request = action.type === 'focus_entity' ? { type: action.type, entityType: action.entityType, entityId: action.entityId } : action
    try {
      const { data } = await api.post('/trace/resolve-action', request)
      show(data.actions[0])
    } catch (failure) { setError(failure.response?.data?.message || 'This workspace view is unavailable. The record may have changed.') }
  }
  const openFullScreen = () => { setPanelOpen(false); navigate('/trace') }

  return <TraceContext value={{ chat, openAction, openFullScreen, panelOpen, setPanelOpen }}>
    <Outlet />
    <div className="trace-ui"><OpenedByTrace onMissingRecord={reportMissingRecord} />{location.pathname === '/trace' ? null : <TraceLauncher />}<TraceConsent /></div>
  </TraceContext>
}

function TraceAssistant() {
  const { user } = useAuth(), location = useLocation()
  const savedLink = location.pathname.startsWith('/trace') ? savedLinkDestination(location) : null
  if (savedLink) return <Navigate to={savedLink} replace />
  return user && canAccessAuthenticatedRoute(user, '/trace') ? <TraceWorkspace key={user.id} userId={user.id} /> : <Outlet />
}

export default TraceAssistant
