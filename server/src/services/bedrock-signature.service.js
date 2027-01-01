import { createHash, createHmac } from 'node:crypto'

const ALGORITHM = 'AWS4-HMAC-SHA256'
const SERVICE = 'bedrock'
const TERMINATOR = 'aws4_request'

const sha256Hex = value => createHash('sha256').update(value, 'utf8').digest('hex')
const hmac = (key, value) => createHmac('sha256', key).update(value, 'utf8').digest()
const signingRegion = () => process.env.AWS_REGION?.trim() || 'us-east-1'
const amzTimestamp = date => date.toISOString().replace(/[:-]|\.\d{3}/g, '')
const encodeStrictly = value => encodeURIComponent(value).replace(/[!'()*]/g, character => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)
const byCodePoint = ([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)
const canonicalPath = pathname => pathname.split('/').map(encodeStrictly).join('/')
const canonicalQuery = searchParams => [...searchParams]
  .map(pair => pair.map(encodeStrictly))
  .sort((left, right) => byCodePoint(left, right) || byCodePoint([left[1]], [right[1]]))
  .map(pair => pair.join('='))
  .join('&')

function deriveSigningKey(secretAccessKey, day, region, service) {
  return [day, region, service, TERMINATOR].reduce(hmac, `AWS4${secretAccessKey}`)
}

function canonicalHeaderBlock(headers) {
  const entries = Object.entries(headers)
    .map(([name, value]) => [name.toLowerCase(), String(value).trim().replace(/\s+/g, ' ')])
    .sort(byCodePoint)
  return {
    canonical: entries.map(([name, value]) => `${name}:${value}\n`).join(''),
    signed: entries.map(([name]) => name).join(';'),
  }
}

function signedHeaders({ url, body, now = new Date() }) {
  const { host, pathname, searchParams } = new URL(url)
  const timestamp = amzTimestamp(now)
  const day = timestamp.slice(0, 8)
  const region = signingRegion()
  const payloadHash = sha256Hex(body)
  const sessionToken = process.env.AWS_SESSION_TOKEN?.trim()
  const headers = {
    'Content-Type': 'application/json',
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': timestamp,
    ...(sessionToken ? { 'x-amz-security-token': sessionToken } : {}),
  }
  const { canonical, signed } = canonicalHeaderBlock({ ...headers, host })
  const canonicalRequest = ['POST', canonicalPath(pathname), canonicalQuery(searchParams), canonical, signed, payloadHash].join('\n')
  const scope = [day, region, SERVICE, TERMINATOR].join('/')
  const stringToSign = [ALGORITHM, timestamp, scope, sha256Hex(canonicalRequest)].join('\n')
  const signingKey = deriveSigningKey(process.env.AWS_SECRET_ACCESS_KEY.trim(), day, region, SERVICE)
  const signature = hmac(signingKey, stringToSign).toString('hex')
  return {
    ...headers,
    Authorization: `${ALGORITHM} Credential=${process.env.AWS_ACCESS_KEY_ID.trim()}/${scope}, SignedHeaders=${signed}, Signature=${signature}`,
  }
}

export { signedHeaders, deriveSigningKey }
