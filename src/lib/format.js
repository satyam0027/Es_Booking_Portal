/** Studio wall clock. Bookings are dated in India, not the server's timezone. */
const STUDIO_TIME_ZONE = 'Asia/Kolkata'

/**
 * @param {number | string} value
 * @returns {string}
 */
export function pad(value) {
  return String(value).padStart(2, '0')
}

/**
 * @param {string | null | undefined} value
 * @returns {number | null}
 */
export function timeToMinutes(value) {
  if (!value) return null
  const match = /^(\d{2}):(\d{2})/.exec(String(value))
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

/**
 * @param {number} minutes
 * @returns {string}
 */
export function minutesToTime(minutes) {
  const clamped = Math.max(0, Math.min(Math.round(minutes), 23 * 60 + 59))
  return `${pad(Math.floor(clamped / 60))}:${pad(clamped % 60)}`
}

/**
 * @param {string | null | undefined} value
 * @returns {string}
 */
export function clock(value) {
  return value ? String(value).slice(0, 5) : ''
}

/**
 * @param {string | null | undefined} value
 * @returns {string}
 */
export function formatTime(value) {
  const minutes = timeToMinutes(value)
  if (minutes == null) return ''
  const hours = Math.floor(minutes / 60)
  const mins = minutes % 60
  const suffix = hours >= 12 ? 'PM' : 'AM'
  const hour = hours % 12 || 12
  return `${hour}:${pad(mins)} ${suffix}`
}

/**
 * @param {number} hours
 * @returns {string}
 */
export function formatHours(hours) {
  const totalMinutes = Math.round(Number(hours) * 60)
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return '0m'
  const wholeHours = Math.floor(totalMinutes / 60)
  const mins = totalMinutes % 60
  if (wholeHours && mins) return `${wholeHours}h ${mins}m`
  if (wholeHours) return `${wholeHours}h`
  return `${mins}m`
}

/**
 * @param {number | string | null | undefined} value
 * @returns {string}
 */
export function formatMoney(value) {
  const amount = Number(value) || 0
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

/**
 * @param {string | null | undefined} value
 * @returns {string}
 */
export function formatDate(value) {
  if (!value) return ''
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value))
  if (!match) return String(value)
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

/**
 * @param {string | null | undefined} value
 * @returns {string}
 */
export function formatDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: STUDIO_TIME_ZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

/** @returns {string} YYYY-MM-DD in the studio timezone. */
export function studioToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: STUDIO_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

/**
 * @param {number} year
 * @param {number} month 1-12
 * @returns {string}
 */
export function formatMonth(year, month) {
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)))
}

/**
 * @param {string | string[] | undefined} value
 * @returns {string}
 */
export function firstParam(value) {
  if (Array.isArray(value)) return value[0] || ''
  return value || ''
}

/**
 * @param {string} role
 * @returns {string}
 */
export function roleLabel(role) {
  return role === 'admin' ? 'Admin' : 'Access'
}
