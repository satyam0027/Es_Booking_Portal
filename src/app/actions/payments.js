'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin, requireUser } from '@/lib/auth'
import { friendlyDbError } from '@/lib/errors'
import { round2 } from '@/lib/pricing'
import { limitWrite } from '@/lib/rate-limit'
import { parsePayment, parseRecordId } from '@/lib/schemas'

/** @param {string | undefined} bookingId */
function refreshPayments(bookingId) {
  revalidatePath('/payments')
  revalidatePath('/dashboard')
  revalidatePath('/bookings')
  if (bookingId) revalidatePath(`/bookings/${bookingId}`)
}

/** @param {object} input */
export async function recordPayment(input) {
  const { supabase, user } = await requireUser()
  const limited = await limitWrite(user.id)
  if (limited) return limited
  const parsed = parsePayment(input)
  if (!parsed.ok) return { error: parsed.error }
  const payment = parsed.data

  const { error } = await supabase.from('payments').insert({
    booking_id: payment.booking_id,
    amount: round2(payment.amount),
    type: payment.type,
    mode: payment.mode,
    paid_on: payment.paid_on,
    reference: payment.reference || null,
    note: payment.note || null,
  })

  if (error) return { error: friendlyDbError(error) }
  refreshPayments(payment.booking_id)
  return { ok: true }
}

/**
 * @param {string} paymentId
 * @param {string} bookingId
 */
export async function deletePayment(paymentId, bookingId) {
  const { supabase, user } = await requireAdmin()
  const limited = await limitWrite(user.id)
  if (limited) return limited
  const payment = parseRecordId(paymentId)
  const booking = parseRecordId(bookingId)
  if (!payment.ok) return { error: payment.error }
  if (!booking.ok) return { error: booking.error }

  const { error } = await supabase.from('payments').delete().eq('id', payment.data.id)
  if (error) return { error: friendlyDbError(error) }
  refreshPayments(booking.data.id)
  return { ok: true }
}
