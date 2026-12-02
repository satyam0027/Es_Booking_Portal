import { z } from 'zod'
import { clock, timeToMinutes } from '@/lib/format'

const DATE = /^\d{4}-\d{2}-\d{2}$/
const MONEY_MAX = 10_000_000

/** @param {z.ZodError} error */
function firstIssue(error) {
  return error.issues[0]?.message || 'Check the form and try again.'
}

/**
 * @param {z.ZodType} schema
 * @param {unknown} input
 */
function parse(schema, input) {
  const result = schema.safeParse(input)
  if (!result.success) return { ok: false, error: firstIssue(result.error) }
  return { ok: true, data: result.data }
}

const dateField = z.string().regex(DATE, 'Choose a valid date.')
const optionalDate = z.preprocess(
  (value) => (value === '' || value == null ? undefined : value),
  dateField.optional(),
)
const uuidField = z.string().uuid('That record was not found.')
const money = z.coerce.number({ error: 'Enter amounts as numbers.' }).finite().min(0, 'Amounts cannot be negative.').max(MONEY_MAX, 'That amount is too large.')
const optionalText = (max) => z.string().trim().max(max, `Keep this under ${max} characters.`).optional().default('')

const hourField = z.string().refine((value) => {
  const minutes = timeToMinutes(value)
  return minutes != null && minutes % 60 === 0
}, 'Choose a time on the hour.')

/** Empty inputs stay blank instead of becoming zero. */
const optionalMoney = z.preprocess(
  (value) => (value === '' || value == null ? undefined : value),
  money.optional(),
)

const optionalRate = z.preprocess(
  (value) => (value === '' || value == null ? null : value),
  z.union([z.null(), money]),
)

const cameraField = z.preprocess(
  (value) => (value === '' || value == null ? null : value),
  z.enum(['2cam', '3cam']).nullable(),
)

const bookingSchema = z.object({
  id: z.union([uuidField, z.literal(''), z.null()]).optional(),
  client_id: z.string().uuid('Choose a client.'),
  booking_date: dateField,
  start_time: hourField,
  end_time: hourField,
  price_mode: z.enum(['fixed', 'manual'], { error: 'Choose a price mode.' }),
  manual_amount: optionalMoney,
  manual_price_note: optionalText(500),
  gst_applied: z.boolean(),
  editing_type: z.enum(['none', 'podcast', 'other'], { error: 'Choose an editing type.' }),
  editing_price: optionalMoney,
  late_night_applied: z.boolean(),
  late_night_charge: optionalMoney,
  discount: optionalMoney,
  notes: optionalText(2000),
  segments: z.array(z.object({
    start_time: hourField,
    end_time: hourField,
    shoot_type: z.enum(['podcast', 'solo', 'board'], { error: 'Choose a shoot type for every segment.' }),
    camera_setup: cameraField.optional(),
    rate_per_hour: optionalMoney,
  })).min(1, 'Add at least one segment.').max(24, 'A booking can have at most 24 segments.'),
  advance_received: z.boolean().optional(),
  advance_amount: optionalMoney,
  advance_mode: z.enum(['upi', 'cash', 'bank', 'cheque', 'card', 'other']).optional(),
  advance_date: optionalDate,
  advance_reference: optionalText(80),
})

/**
 * Shape check, then the studio's open and close times (10:00–22:00 unless settings say otherwise).
 * @param {unknown} input
 * @param {{ open_time?: string, close_time?: string }} settings
 */
export function parseBooking(input, settings) {
  const parsed = parse(bookingSchema, input)
  if (!parsed.ok) return parsed

  const open = timeToMinutes(settings.open_time)
  const close = timeToMinutes(settings.close_time)
  const start = timeToMinutes(parsed.data.start_time)
  const end = timeToMinutes(parsed.data.end_time)
  const window = `${clock(settings.open_time) || '10:00'} and ${clock(settings.close_time) || '22:00'}`
  if (open == null || close == null || start == null || end == null || start < open || end > close || end <= start) {
    return { ok: false, error: `Times must stay between ${window}.` }
  }
  return parsed
}

const clientSchema = z.object({
  id: z.union([uuidField, z.literal(''), z.null()]).optional(),
  name: z.string().trim().min(1, 'A client name is required.').max(120, 'Keep the name under 120 characters.'),
  phone: optionalText(40),
  email: z.string().trim().max(160).optional().default(''),
  company: optionalText(160),
  gstin: optionalText(15),
  notes: optionalText(2000),
  rate_2cam: optionalRate.optional(),
  rate_3cam: optionalRate.optional(),
}).superRefine((value, ctx) => {
  if (value.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) {
    ctx.addIssue({ code: 'custom', message: 'Enter a valid email, or leave it blank.', path: ['email'] })
  }
  if (value.gstin && !/^[0-9A-Z]{15}$/.test(value.gstin.toUpperCase())) {
    ctx.addIssue({ code: 'custom', message: 'GSTIN should be 15 letters and numbers.', path: ['gstin'] })
  }
})

/** @param {unknown} input */
export function parseClient(input) {
  return parse(clientSchema, input)
}

const paymentSchema = z.object({
  booking_id: z.string().uuid('Choose a booking.'),
  amount: money.refine((value) => value > 0, 'Enter an amount greater than zero.'),
  type: z.enum(['advance', 'payment', 'refund'], { error: 'Choose a payment type.' }),
  mode: z.enum(['upi', 'cash', 'bank', 'cheque', 'card', 'other'], { error: 'Choose how it was paid.' }),
  paid_on: dateField,
  reference: optionalText(80),
  note: optionalText(500),
})

/** @param {unknown} input */
export function parsePayment(input) {
  return parse(paymentSchema, input)
}

const settingsSchema = z.object({
  open_time: hourField,
  close_time: hourField,
  default_rate: money,
  rate_3cam: money,
  podcast_editing_price: money,
  gst_percent: money.max(100, 'GST percent cannot be more than 100.'),
}).superRefine((value, ctx) => {
  const open = timeToMinutes(value.open_time)
  const close = timeToMinutes(value.close_time)
  if (open == null || close == null || close <= open) {
    ctx.addIssue({ code: 'custom', message: 'Close time has to be later than open time.' })
  }
})

/** @param {FormData} formData */
export function parseSettings(formData) {
  return parse(settingsSchema, {
    open_time: formData.get('open_time'),
    close_time: formData.get('close_time'),
    default_rate: formData.get('default_rate'),
    rate_3cam: formData.get('rate_3cam'),
    podcast_editing_price: formData.get('podcast_editing_price'),
    gst_percent: formData.get('gst_percent'),
  })
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email.').max(160),
  password: z.string().min(1, 'Enter your email and password.').max(128),
})

/** @param {FormData} formData */
export function parseLogin(formData) {
  return parse(loginSchema, {
    email: formData.get('email'),
    password: formData.get('password'),
  })
}

const staffSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email.').max(160),
  password: z.string().min(8, 'Use a password of at least 8 characters.').max(72, 'Use a password of at most 72 characters.'),
  role: z.enum(['admin', 'access'], { error: 'Choose a valid role.' }),
})

/** @param {unknown} input */
export function parseStaffUser(input) {
  return parse(staffSchema, input)
}

const cancelSchema = z.object({
  id: uuidField,
  reason: z.string().trim().min(1, 'A cancellation reason is required.').max(500, 'Keep the reason under 500 characters.'),
  advance: z.enum(['kept', 'refunded']).optional(),
  refundAmount: money.optional(),
})

/**
 * @param {string} id
 * @param {unknown} input
 */
export function parseCancel(id, input) {
  const reason = typeof input === 'string' ? input : input?.reason
  const advance = typeof input === 'object' && input?.advance === 'refunded' ? 'refunded' : 'kept'
  return parse(cancelSchema, {
    id,
    reason,
    advance,
    refundAmount: typeof input === 'object' ? input?.refundAmount : undefined,
  })
}

const statusSchema = z.object({
  id: uuidField,
  status: z.enum(['confirmed', 'completed'], { error: 'Choose confirmed or completed.' }),
})

/** @param {string} id @param {unknown} status */
export function parseStatus(id, status) {
  return parse(statusSchema, { id, status })
}

/** @param {unknown} id */
export function parseRecordId(id) {
  return parse(z.object({ id: uuidField }), { id })
}

const rangeSchema = z.object({
  start: dateField,
  end: dateField,
})

/** @param {unknown} start @param {unknown} end */
export function parseDateRange(start, end) {
  return parse(rangeSchema, { start, end })
}

const roleSchema = z.object({
  userId: uuidField,
  role: z.enum(['admin', 'access'], { error: 'Choose a valid role.' }),
})

/** @param {unknown} userId @param {unknown} role */
export function parseRoleChange(userId, role) {
  return parse(roleSchema, { userId, role })
}
