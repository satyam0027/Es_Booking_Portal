import { clock, timeToMinutes } from '@/lib/format'

/**
 * Round to paise. Mirrors Postgres `round(value, 2)` closely enough for the live preview.
 * saveBooking recomputes the total with priceBooking. save_booking does it again in Postgres.
 * @param {number | string | null | undefined} value
 * @returns {number}
 */
export function round2(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return 0
  return Math.round((amount + Number.EPSILON) * 100) / 100
}

/**
 * @param {object | null | undefined} source
 * @param {string[]} names
 */
function pick(source, names) {
  for (const name of names) {
    if (source && source[name] !== undefined) return source[name]
  }
  return undefined
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function hasNumber(value) {
  return value !== '' && value != null && Number.isFinite(Number(value))
}

/**
 * Card rate for a segment when the user has not typed one.
 * Podcast with 3 cameras uses the 3-camera rate. Everything else uses the studio rate.
 * @param {string | null | undefined} shootType
 * @param {string | null | undefined} cameraSetup
 * @param {{ defaultRate?: number, default_rate?: number, rate3cam?: number, rate_3cam?: number }} [rates]
 * @returns {number}
 */
export function defaultHourlyRate(shootType, cameraSetup, rates = {}) {
  const standard = round2(pick(rates, ['defaultRate', 'default_rate']) ?? 2000)
  const threeCam = round2(pick(rates, ['rate3cam', 'rate_3cam']) ?? 3000)
  if (shootType === 'podcast' && cameraSetup === '3cam') return threeCam
  return standard
}

/**
 * @param {string | null | undefined} start
 * @param {string | null | undefined} end
 * @returns {number}
 */
export function hoursBetween(start, end) {
  const startMinutes = timeToMinutes(start)
  const endMinutes = timeToMinutes(end)
  if (startMinutes == null || endMinutes == null || endMinutes <= startMinutes) return 0
  return (endMinutes - startMinutes) / 60
}

/**
 * One pricing formula for the live summary and the saved snapshot.
 * A typed `ratePerHour` is kept. A missing rate falls back to the rate card.
 * Manual mode replaces the segment sum and still adds editing, late night, discount, and GST.
 * GST is calculated on the subtotal and added on top.
 *
 * @param {object} input
 * @param {object} [settings]
 */
export function priceBooking(input, settings = {}) {
  const rates = {
    defaultRate: pick(input, ['defaultRate', 'default_rate']) ?? settings.default_rate,
    rate3cam: pick(input, ['rate3cam', 'rate_3cam']) ?? settings.rate_3cam,
  }
  const podcastEditingPrice = round2(
    pick(input, ['podcastEditingPrice', 'podcast_editing_price']) ?? settings.podcast_editing_price ?? 3000,
  )
  const gstPercent = round2(pick(input, ['gstPercent', 'gst_percent']) ?? settings.gst_percent ?? 18)
  const priceMode = pick(input, ['priceMode', 'price_mode']) === 'manual' ? 'manual' : 'fixed'
  const editingType = pick(input, ['editingType', 'editing_type']) || 'none'

  const segments = [...(input.segments || [])]
    .sort((left, right) => {
      const leftStart = timeToMinutes(pick(left, ['startTime', 'start_time'])) || 0
      const rightStart = timeToMinutes(pick(right, ['startTime', 'start_time'])) || 0
      return leftStart - rightStart
    })
    .map((segment) => {
      const shootType = pick(segment, ['shootType', 'shoot_type']) || 'podcast'
      const requestedCamera = pick(segment, ['cameraSetup', 'camera_setup'])
      const camera = shootType === 'podcast' && requestedCamera === '3cam'
        ? '3cam'
        : shootType === 'podcast'
          ? '2cam'
          : null
      const typedRate = pick(segment, ['ratePerHour', 'rate_per_hour'])
      const rate = hasNumber(typedRate) ? round2(typedRate) : defaultHourlyRate(shootType, camera, rates)
      const start = clock(pick(segment, ['startTime', 'start_time']))
      const end = clock(pick(segment, ['endTime', 'end_time']))
      const hours = hoursBetween(start, end)
      return {
        start_time: start,
        end_time: end,
        shoot_type: shootType,
        camera_setup: camera,
        rate_per_hour: rate,
        hours,
        amount: round2(hours * rate),
      }
    })

  const segmentSum = round2(segments.reduce((sum, segment) => sum + segment.amount, 0))
  const editingGiven = pick(input, ['editingPrice', 'editing_price'])
  let editing = 0
  if (editingType === 'podcast') editing = hasNumber(editingGiven) ? round2(editingGiven) : podcastEditingPrice
  if (editingType === 'other') editing = round2(editingGiven || 0)

  const lateApplied = Boolean(pick(input, ['lateNightApplied', 'late_night_applied']))
  const late = lateApplied ? round2(pick(input, ['lateNightCharge', 'late_night_charge']) || 0) : 0
  const discount = round2(input.discount || 0)
  const manualAmount = round2(pick(input, ['manualAmount', 'manual_amount']) || 0)
  const base = priceMode === 'manual' ? manualAmount : segmentSum
  const subtotal = round2(base + editing + late - discount)
  const gstApplied = Boolean(pick(input, ['gstApplied', 'gst_applied']))
  const gstAmount = gstApplied ? round2((subtotal * gstPercent) / 100) : 0
  const total = round2(subtotal + gstAmount)
  const advance = input.advance_received === false
    ? 0
    : round2(pick(input, ['advance', 'advance_amount']) || 0)

  return {
    segments,
    segmentSum,
    editing,
    late,
    discount,
    manualAmount,
    base,
    subtotal,
    gstPercent,
    gstAmount,
    total,
    advance,
    balanceDue: round2(total - advance),
  }
}

/**
 * Drop client totals and the GST percent. Segment rates, discounts, and editing
 * prices stay, because staff type those on purpose. GST percent always comes from settings.
 * @param {object} input
 * @param {object} settings
 */
export function trustedBookingInput(input, settings) {
  const segments = (input.segments || []).map((segment) => ({
    start_time: pick(segment, ['start_time', 'startTime']),
    end_time: pick(segment, ['end_time', 'endTime']),
    shoot_type: pick(segment, ['shoot_type', 'shootType']),
    camera_setup: pick(segment, ['camera_setup', 'cameraSetup']),
    rate_per_hour: pick(segment, ['rate_per_hour', 'ratePerHour']),
  }))

  return {
    ...input,
    segments,
    gst_percent: settings.gst_percent,
    default_rate: settings.default_rate,
    rate_3cam: settings.rate_3cam,
    podcast_editing_price: settings.podcast_editing_price,
    gstPercent: undefined,
    defaultRate: undefined,
    rate3cam: undefined,
    podcastEditingPrice: undefined,
    subtotal: undefined,
    gst_amount: undefined,
    gstAmount: undefined,
    total: undefined,
  }
}

/**
 * @param {string | null | undefined} value
 * @returns {boolean}
 */
function onTheHour(value) {
  const minutes = timeToMinutes(value)
  return minutes != null && minutes % 60 === 0 && /^\d{2}:\d{2}/.test(clock(value))
}

const ADVANCE_MODES = ['upi', 'cash', 'bank', 'cheque', 'card', 'other']

/**
 * @param {object} input
 * @param {object} settings
 * @returns {string | null}
 */
export function bookingError(input, settings) {
  if (!input.client_id) return 'Choose a client.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.booking_date || '')) return 'Choose a valid date.'
  if (!['fixed', 'manual'].includes(input.price_mode)) return 'Choose a price mode.'
  if (input.price_mode === 'manual' && !String(input.manual_price_note || '').trim()) {
    return 'A note is required when the price is manual.'
  }
  if (!['none', 'podcast', 'other'].includes(input.editing_type)) return 'Choose an editing type.'
  if (!Array.isArray(input.segments) || input.segments.length === 0) {
    return 'Add at least one segment.'
  }

  const amounts = [input.discount, input.editing_price, input.late_night_charge, input.manual_amount, input.gst_percent]
  if (amounts.some((value) => value !== '' && value != null && !Number.isFinite(Number(value)))) {
    return 'Enter amounts as numbers.'
  }
  if (amounts.some((value) => Number(value) < 0)) return 'Amounts cannot be negative.'

  const gstPercent = Number(input.gst_percent ?? settings.gst_percent ?? 0)
  if (gstPercent < 0 || gstPercent > 100) return 'GST percent must be between 0 and 100.'

  const open = timeToMinutes(settings.open_time)
  const close = timeToMinutes(settings.close_time)
  const hoursLabel = `${clock(settings.open_time)} and ${clock(settings.close_time)}`
  if (!onTheHour(input.start_time) || !onTheHour(input.end_time)) {
    return `Choose an hour between ${hoursLabel}.`
  }

  const bookingStart = timeToMinutes(input.start_time)
  const bookingEnd = timeToMinutes(input.end_time)
  if (open == null || close == null || bookingStart < open || bookingEnd > close || bookingEnd <= bookingStart) {
    return `Times must stay between ${hoursLabel}.`
  }

  /** @type {{ start: number, end: number }[]} */
  const ranges = []
  for (const segment of input.segments) {
    if (!onTheHour(segment.start_time) || !onTheHour(segment.end_time)) {
      return 'Each segment must start and end on the hour.'
    }
    const start = timeToMinutes(segment.start_time)
    const end = timeToMinutes(segment.end_time)
    if (start == null || end == null || end <= start) return 'Each segment must end after it starts.'
    if (start < open || end > close) return `Times must stay between ${hoursLabel}.`
    if (!['podcast', 'solo', 'board'].includes(segment.shoot_type)) return 'Choose a shoot type for every segment.'
    if (segment.shoot_type === 'podcast' && !['2cam', '3cam'].includes(segment.camera_setup)) {
      return 'Podcast segments need a 2-camera or 3-camera setup.'
    }
    if (segment.rate_per_hour !== '' && segment.rate_per_hour != null) {
      const rate = Number(segment.rate_per_hour)
      if (!Number.isFinite(rate) || rate < 0) return 'Hourly rates cannot be negative.'
    }
    ranges.push({ start, end })
  }

  ranges.sort((a, b) => a.start - b.start)
  if (ranges[0].start !== bookingStart || ranges[ranges.length - 1].end !== bookingEnd) {
    return 'Segments must cover the whole booking, from the start time to the end time.'
  }
  for (let index = 1; index < ranges.length; index += 1) {
    if (ranges[index].start !== ranges[index - 1].end) {
      return 'Segments must be continuous, with no gaps or overlaps.'
    }
  }

  if (input.advance_received) {
    const advance = Number(input.advance_amount)
    if (!Number.isFinite(advance) || advance <= 0) return 'Enter the advance amount.'
    if (!ADVANCE_MODES.includes(input.advance_mode)) return 'Choose how the advance was paid.'
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.advance_date || '')) return 'Choose the advance date.'
  }

  const priced = priceBooking(input, settings)
  if (priced.subtotal < 0) return 'Discount is larger than the booking amount.'
  return null
}

/**
 * @param {object} input
 * @param {object} settings
 */
export function normalizeBookingPayload(input, settings) {
  const priced = priceBooking(input, settings)
  return {
    id: input.id || null,
    client_id: input.client_id,
    booking_date: input.booking_date,
    price_mode: input.price_mode,
    manual_amount: priced.manualAmount,
    manual_price_note: input.price_mode === 'manual' ? String(input.manual_price_note || '').trim() : '',
    gst_applied: Boolean(input.gst_applied),
    gst_percent: priced.gstPercent,
    late_night_applied: Boolean(input.late_night_applied),
    late_night_charge: priced.late,
    editing_type: input.editing_type,
    editing_price: priced.editing,
    discount: priced.discount,
    notes: String(input.notes || '').trim(),
    segments: priced.segments.map((segment) => ({
      start_time: segment.start_time,
      end_time: segment.end_time,
      shoot_type: segment.shoot_type,
      camera_setup: segment.camera_setup,
      rate_per_hour: segment.rate_per_hour,
    })),
  }
}

/**
 * Recover the typed manual studio amount from a saved booking.
 * @param {object} booking
 * @returns {number}
 */
export function manualAmountFromBooking(booking) {
  const editing = booking.editing_type === 'none' ? 0 : Number(booking.editing_price)
  const late = booking.late_night_applied ? Number(booking.late_night_charge) : 0
  return round2(Number(booking.subtotal) - editing - late + Number(booking.discount))
}

/**
 * @param {{ type: string, amount: number | string }[] | null | undefined} payments
 * @returns {number}
 */
export function netPaid(payments) {
  return round2(
    (payments || []).reduce((sum, payment) => {
      const amount = Number(payment.amount) || 0
      return sum + (payment.type === 'refund' ? -amount : amount)
    }, 0),
  )
}

/**
 * @param {number | string} total
 * @param {{ type: string, amount: number | string }[] | null | undefined} payments
 * @returns {number}
 */
export function balanceDue(total, payments) {
  return round2(Number(total) - netPaid(payments))
}

/**
 * Unpaid, partially paid, or fully paid. A zero balance counts as fully paid.
 * @param {number | string} total
 * @param {{ type: string, amount: number | string }[] | null | undefined} payments
 * @returns {'unpaid' | 'partial' | 'paid'}
 */
export function paymentStatus(total, payments) {
  const paid = netPaid(payments)
  const due = balanceDue(total, payments)
  if (due <= 0) return 'paid'
  if (paid > 0) return 'partial'
  return 'unpaid'
}
