const bullet = /^\s*(?:[-*•]|\d+\.)\s+/
const emphasised = (text) => text.split(/\*\*([^*]+)\*\*/g).map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : part))

function TraceText({ content }) {
  return String(content).split(/\n{2,}/).map((block, index) => {
    const lines = block.split('\n').filter((line) => line.trim())
    if (lines.length && lines.every((line) => bullet.test(line))) return <ul key={index}>{lines.map((line, row) => <li key={row}>{emphasised(line.replace(bullet, ''))}</li>)}</ul>
    return <p key={index}>{emphasised(lines.join('\n'))}</p>
  })
}

export default TraceText
