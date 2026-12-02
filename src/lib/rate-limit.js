/** @type {Map<string, number[]>} */
const hits = new Map()

/**
 * Sliding window. Returns false when the key is over the limit.
 * This memory is per server process. On several Vercel instances, use a shared store.
 * @param {string} key
 * @param {number} limit
 * @param {number} windowMs
 */
export function rateLimit(key, limit, windowMs) {
  const now = Date.now()
  const recent = (hits.get(key) || []).filter((time) => now - time < windowMs)
  if (recent.length >= limit) {
    hits.set(key, recent)
    return false
  }
  recent.push(now)
  hits.set(key, recent)
  if (hits.size > 5000) {
    for (const [name, times] of hits) {
      if (times.every((time) => now - time >= windowMs)) hits.delete(name)
    }
  }
  return true
}

/** @returns {Promise<string>} */
export async function clientAddress() {
  const { headers } = await import('next/headers')
  const headerStore = await headers()
  const forwarded = headerStore.get('x-forwarded-for')
  const ip = (forwarded ? forwarded.split(',')[0] : headerStore.get('x-real-ip') || 'local').trim()
  return ip.slice(0, 80) || 'local'
}

/** @param {string} email */
export async function limitLogin(email) {
  const ip = await clientAddress()
  const addressOk = rateLimit(`login:${ip}`, 10, 15 * 60 * 1000)
  const accountOk = rateLimit(`login:${ip}:${email}`, 8, 15 * 60 * 1000)
  if (addressOk && accountOk) return null
  return { error: 'Too many sign-in attempts. Wait 15 minutes and try again.' }
}

/** @param {string} userId */
export async function limitWrite(userId) {
  if (rateLimit(`write:${userId}`, 40, 60 * 1000)) return null
  return { error: 'Too many changes. Wait a minute and try again.' }
}
