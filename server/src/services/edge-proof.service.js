const CURVE = { name: 'ECDH', namedCurve: 'P-256' }
const STEP_MS = 30_000
const KEPT_SESSIONS = 200
const sessions = new Map()

const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
const publicKey = (raw) => crypto.subtle.importKey('raw', bytes(raw), CURVE, false, [])
const privateKey = (pkcs8) => crypto.subtle.importKey('pkcs8', bytes(pkcs8), CURVE, false, ['deriveBits'])
const sharedBits = async (theirs, mine) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, mine, 256))

async function sessionKey(throwaway, originPrivate, edgePublic) {
  const mine = await privateKey(originPrivate)
  const secret = new Uint8Array(64)
  secret.set(await sharedBits(await publicKey(throwaway), mine), 0)
  secret.set(await sharedBits(await publicKey(edgePublic), mine), 32)
  const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey'])
  secret.fill(0)
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: bytes(throwaway), info: new TextEncoder().encode('edge to origin') }, material, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['verify'])
}

function remember(throwaway, key) {
  if (sessions.size >= KEPT_SESSIONS) sessions.delete(sessions.keys().next().value)
  sessions.set(throwaway, key)
}

export async function isEdgeProof(proof, originPrivate, edgePublic, now = Date.now()) {
  if (!originPrivate || !edgePublic || typeof proof !== 'string' || proof.length > 200) return false
  const [throwaway = '', mark = ''] = proof.split('.')
  try {
    const known = sessions.get(throwaway)
    const key = known ?? (await sessionKey(throwaway, originPrivate, edgePublic))
    const step = Math.floor(now / STEP_MS)
    for (const at of [step, step - 1, step + 1]) {
      if (!(await crypto.subtle.verify('HMAC', key, bytes(mark), new TextEncoder().encode(String(at))))) continue
      if (!known) remember(throwaway, key)
      return true
    }
  } catch { return false }
  return false
}
