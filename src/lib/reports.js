import { hoursBetween, round2 } from '@/lib/pricing'

/**
 * @param {{ type: string, amount: number | string }[] | null | undefined} payments
 * @param {string} type
 */
function sumType(payments, type) {
  return round2(
    (payments || []).reduce((sum, payment) => (
      payment.type === type ? sum + (Number(payment.amount) || 0) : sum
    ), 0),
  )
}

/**
 * Advance still held on a cancelled booking. Refunds reduce it. Active bookings contribute 0.
 * @param {object} booking
 */
export function keptAdvance(booking) {
  if (booking.status !== 'cancelled') return 0
  return round2(Math.max(0, sumType(booking.payments, 'advance') - sumType(booking.payments, 'refund')))
}

/**
 * Advance received, before refunds.
 * @param {{ type: string, amount: number | string }[] | null | undefined} payments
 */
export function advanceHeld(payments) {
  return round2(Math.max(0, sumType(payments, 'advance') - sumType(payments, 'refund')))
}

/**
 * Recognised revenue for one booking. Cancelled totals are excluded.
 * An advance that was kept is still revenue.
 * @param {object} booking
 */
export function recognizedGross(booking) {
  if (booking.status === 'cancelled') return keptAdvance(booking)
  return round2(booking.total)
}

/**
 * GST on bookings that still stand. Kept advances are not split back into GST.
 * @param {object} booking
 */
export function recognizedGst(booking) {
  if (booking.status === 'cancelled') return 0
  return round2(booking.gst_amount)
}

/**
 * @param {object[]} bookings
 */
export function sumRecognized(bookings) {
  const gross = round2((bookings || []).reduce((sum, booking) => sum + recognizedGross(booking), 0))
  const gst = round2((bookings || []).reduce((sum, booking) => sum + recognizedGst(booking), 0))
  return { gross, gst, net: round2(gross - gst) }
}

/**
 * @param {string} from
 * @param {string} to
 */
export function inclusiveDays(from, to) {
  const start = Date.parse(`${from}T00:00:00Z`)
  const end = Date.parse(`${to}T00:00:00Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 0
  return Math.round((end - start) / 86400000) + 1
}

/**
 * @param {string} iso YYYY-MM-DD
 * @param {number} days
 */
export function shiftIso(iso, days) {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  date.setUTCDate(date.getUTCDate() + days)
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

/** Monday–Sunday containing the studio date. */
export function weekRange(iso) {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  const weekday = date.getUTCDay()
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday
  const start = shiftIso(iso, mondayOffset)
  return { start, end: shiftIso(start, 6) }
}

/** @param {string} iso */
export function monthRange(iso) {
  const [year, month] = iso.split('-').map(Number)
  const pad = (value) => String(value).padStart(2, '0')
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return { start: `${year}-${pad(month)}-01`, end: `${year}-${pad(month)}-${pad(last)}` }
}

/**
 * Booked hours on bookings that still hold the room.
 * @param {object[]} bookings
 */
export function bookedHours(bookings) {
  return round2((bookings || []).reduce((sum, booking) => {
    if (booking.status === 'cancelled') return sum
    const segments = booking.booking_segments || booking.segments || []
    return sum + segments.reduce((hours, segment) => (
      hours + hoursBetween(segment.start_time, segment.end_time)
    ), 0)
  }, 0))
}

/**
 * Studio utilization against 12 bookable hours a day.
 * @param {object[]} bookings
 * @param {number} dayCount
 */
export function utilization(bookings, dayCount) {
  const available = Math.max(0, dayCount) * 12
  const booked = bookedHours(bookings)
  return {
    booked,
    available,
    ratio: available ? booked / available : 0,
  }
}

/**
 * @param {string} date
 * @param {'day' | 'month' | 'year'} group
 */
export function periodKey(date, group) {
  const iso = String(date || '')
  if (group === 'year') return iso.slice(0, 4)
  if (group === 'month') return iso.slice(0, 7)
  return iso.slice(0, 10)
}

/**
 * @param {object[]} bookings
 * @param {'day' | 'month' | 'year'} group
 */
export function revenueByPeriod(bookings, group) {
  /** @type {Map<string, { gross: number, gst: number }>} */
  const buckets = new Map()
  for (const booking of bookings || []) {
    const key = periodKey(booking.booking_date, group)
    const current = buckets.get(key) || { gross: 0, gst: 0 }
    current.gross += recognizedGross(booking)
    current.gst += recognizedGst(booking)
    buckets.set(key, current)
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([period, amounts]) => ({
      period,
      gross: round2(amounts.gross),
      gst: round2(amounts.gst),
      net: round2(amounts.gross - amounts.gst),
    }))
}
