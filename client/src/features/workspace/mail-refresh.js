// Silently asks the server to enqueue an incremental mailbox sync when the
// authenticated workspace opens, and again when the tab comes back after being
// hidden for more than a minute. Errors are ignored; there is no UI.
const HIDDEN_THRESHOLD_MS = 60_000
const MIN_INTERVAL_MS = 30_000

function createMailRefresher({ request, storageKey, now = () => Date.now(), minIntervalMs = MIN_INTERVAL_MS, hiddenThresholdMs = HIDDEN_THRESHOLD_MS }) {
  let lastSentAt = -Infinity, hiddenAt = null, inFlight = false
  function trigger() {
    const at = now()
    // Keep the debounce across full reloads and React strict-mode remounts.
    if (storageKey) {
      try {
        const saved = Number(sessionStorage.getItem(storageKey))
        if (saved > 0 && saved <= at) lastSentAt = Math.max(saved, lastSentAt)
      } catch { /* Storage can be disabled. Use the in-memory timestamp. */ }
    }
    if (inFlight || at - lastSentAt < minIntervalMs) return false
    if (storageKey) {
      try { sessionStorage.setItem(storageKey, String(at)) } catch { /* Storage unavailable. */ }
    }
    lastSentAt = at; inFlight = true
    Promise.resolve().then(request).catch(() => {}).finally(() => { inFlight = false })
    return true
  }
  return {
    trigger,
    hidden() { if (hiddenAt === null) hiddenAt = now() },
    visible() {
      const was = hiddenAt
      hiddenAt = null
      return was !== null && now() - was > hiddenThresholdMs ? trigger() : false
    },
  }
}

export { createMailRefresher }
