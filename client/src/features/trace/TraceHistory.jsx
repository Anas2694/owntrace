import { useTrace } from './trace-context.js'

function TraceHistory({ close }) {
  const { chat } = useTrace()
  function remove(id) {
    if (window.confirm('Delete this TRACE conversation and its saved messages? This cannot be undone.')) chat.deleteConversation(id)
  }
  return <section className="trace-history" aria-label="Recent TRACE conversations"><h2>Your conversations</h2><p>Saved privately to your OwnTrace account.</p>
    {chat.history.length ? <ul>{chat.history.map((item) => <li key={item.id}><button type="button" disabled={chat.busy} onClick={() => { chat.setDraft(''); chat.openConversation(item.id); close() }}><strong>{item.title}</strong><small>{new Date(item.updatedAt).toLocaleDateString()}</small></button><button type="button" className="trace-round" disabled={chat.busy} aria-label={`Delete conversation: ${item.title}`} onClick={() => remove(item.id)}>×</button></li>)}</ul> : <p>No saved conversations yet.</p>}
  </section>
}

export default TraceHistory
