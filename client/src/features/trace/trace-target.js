const recordId = /^[a-f\d]{24}$/i

function recordSelector({ pathname, search }) {
  const params = new URLSearchParams(search)
  const id = params.get('focus') || /^\/accounts\/([^/]+)$/.exec(pathname)?.[1]
  if (recordId.test(id || '')) return `#dx-main [data-trace-entity="${id}"]`
  return pathname === '/top-k' && (params.get('search') || params.get('status')) ? '#dx-main .ot-top-k-application' : null
}

function openedTarget(location) {
  if (!location.state?.openedByTrace) return null
  const record = recordSelector(location)
  if (record) return { look: record, doing: 'Here it is', isRecord: true }
  return { look: '#dx-main .dx-screen-header, #dx-main h1, main form, main h1', doing: 'Opened this page', isRecord: false }
}

export { openedTarget }
