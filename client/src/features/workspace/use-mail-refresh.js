import { useEffect } from 'react'
import api from '../../services/api.js'
import { createMailRefresher } from './mail-refresh.js'

function useMailRefresh(userId) {
  useEffect(() => {
    if (!userId || typeof document === 'undefined') return undefined
    const refresher = createMailRefresher({
      request: () => api.post('/mail/sync-now', {}),
      storageKey: `owntrace:mail-refresh:${userId}`,
    })
    refresher.trigger()
    const onVisibility = () => { if (document.visibilityState === 'hidden') refresher.hidden(); else refresher.visible() }
    const onBlur = () => refresher.hidden()
    const onFocus = () => refresher.visible()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
    }
  }, [userId])
}

export default useMailRefresh
