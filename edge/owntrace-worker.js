const CURVE = { name: 'ECDH', namedCurve: 'P-256' }
const STEP_MS = 30_000
const SESSION_MS = 3_600_000
let session
let made = { step: -1, proof: '' }

const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
const base64 = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)))
const sharedBits = async (theirs, mine) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, mine, 256))

async function startSession(env) {
  const origin = await crypto.subtle.importKey('raw', bytes(env.ORIGIN_PUBLIC), CURVE, false, [])
  const identity = await crypto.subtle.importKey('pkcs8', bytes(env.EDGE_PRIVATE), CURVE, false, ['deriveBits'])
  const throwaway = await crypto.subtle.generateKey(CURVE, false, ['deriveBits'])
  const shown = await crypto.subtle.exportKey('raw', throwaway.publicKey)
  const secret = new Uint8Array(64)
  secret.set(await sharedBits(origin, throwaway.privateKey), 0)
  secret.set(await sharedBits(origin, identity), 32)
  const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey'])
  secret.fill(0)
  const key = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: shown, info: new TextEncoder().encode('edge to origin') }, material, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign'])
  return { key, shown: base64(shown), until: Date.now() + SESSION_MS }
}

async function proofNow(env) {
  if (!env?.EDGE_PRIVATE || !env.ORIGIN_PUBLIC) return ''
  const step = Math.floor(Date.now() / STEP_MS)
  if (made.step === step) return made.proof
  if (!session || session.until < Date.now()) session = await startSession(env)
  const mark = await crypto.subtle.sign('HMAC', session.key, new TextEncoder().encode(String(step)))
  made = { step, proof: session.shown + '.' + base64(mark) }
  return made.proof
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const host = url.host
    url.hostname = env.ORIGIN
    const forwarded = new Request(url, request)
    forwarded.headers.set('x-forwarded-host', host)
    forwarded.headers.set('x-edge-proof', await proofNow(env))
    const address = request.headers.get('cf-connecting-ip')
    if (address) forwarded.headers.set('x-forwarded-for', address)
    return fetch(forwarded, { redirect: 'manual' })
  },
}
