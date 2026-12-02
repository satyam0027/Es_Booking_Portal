'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin, requireUser } from '@/lib/auth'
import { friendlyDbError } from '@/lib/errors'
import { clock, formatTime, studioToday, timeToMinutes } from '@/lib/format'
import { bookingError, normalizeBookingPayload, round2, trustedBookingInput } from '@/lib/pricing'
import { limitWrite } from '@/lib/rate-limit'
import { advanceHeld } from '@/lib/reports'
import { parseBooking, parseCancel, parseDateRange, parseRecordId, parseStatus } from '@/lib/schemas'
import { getSettings } from '@/lib/settings'

/** @param {string | undefined} id */
function refreshBookingViews(id) {
  revalidatePath('/calendar')
  revalidatePath('/bookings')
  revalidatePath('/payments')
  revalidatePath('/dashboard')
  if (id) {
    revalidatePath(`/bookings/${id}`)
    revalidatePath(`/bookings/${id}/edit`)
  }
}

/** @param {object} input */
export async function saveBooking(input) {
  const { supabase, user } = await requireUser()
  const limited = await limitWrite(user.id)
  if (limited) return limited

  const settings = await getSettings(supabase)
  const parsed = parseBooking(input, settings)
  if (!parsed.ok) return { error: parsed.error }
  const trusted = trustedBookingInput(parsed.data, settings)
  const problem = bookingError(trusted, settings)
  if (problem) return { error: problem }

  const payload = normalizeBookingPayload(trusted, settings)
  const start = timeToMinutes(payload.segments[0].start_time)
  const end = timeToMinutes(payload.segments[payload.segments.length - 1].end_time)
  const { data: existing, error: overlapError } = await supabase
    .from('bookings')
    .select('id, start_time, end_time, clients(name)')
    .eq('booking_date', payload.booking_date)
    .neq('status', 'cancelled')

  if (overlapError) return { error: friendlyDbError(overlapError) }

  const conflict = (existing || []).find((booking) => {
    if (payload.id && booking.id === payload.id) return false
    const otherStart = timeToMinutes(booking.start_time)
    const otherEnd = timeToMinutes(booking.end_time)
    return start < otherEnd && otherStart < end
  })

  if (conflict) {
    const client = Array.isArray(conflict.clients) ? conflict.clients[0] : conflict.clients
    const name = client?.name || 'another booking'
    return {
      error: `That time overlaps ${name} (${formatTime(conflict.start_time)}–${formatTime(conflict.end_time)}).`,
    }
  }

  const { data, error } = await supabase.rpc('save_booking', { payload })

  if (error) return { error: friendlyDbError(error) }

  if (trusted.advance_received) {
    const { error: paymentError } = await supabase.from('payments').insert({
      booking_id: data,
      amount: round2(trusted.advance_amount),
      type: 'advance',
      mode: trusted.advance_mode,
      paid_on: trusted.advance_date,
      reference: String(trusted.advance_reference || '').trim() || null,
      note: 'Advance received with the booking',
    })
    if (paymentError) {
      refreshBookingViews(data)
      return {
        error: `The booking was saved, but the advance was not recorded. ${friendlyDbError(paymentError)}`,
        id: data,
      }
    }
  }

  refreshBookingViews(data)
  return { ok: true, id: data }
}

/**
 * Bookings visible between two dates, including cancelled ones.
 * @param {string} start
 * @param {string} end
 */
export async function listCalendarBookings(start, end) {
  const { supabase } = await requireUser()
  const parsed = parseDateRange(start, end)
  if (!parsed.ok) return { error: parsed.error }
  start = parsed.data.start
  end = parsed.data.end

  const { data, error } = await supabase
    .from('bookings')
    .select('id, booking_date, start_time, end_time, status, clients(name)')
    .gte('booking_date', start)
    .lte('booking_date', end)
    .order('start_time', { ascending: true })

  if (error) return { error: friendlyDbError(error) }
  return { events: (data || []).map(toCalendarEvent) }
}

/**
 * @param {object} booking
 */
function toCalendarEvent(booking) {
  const client = Array.isArray(booking.clients) ? booking.clients[0] : booking.clients
  return {
    id: booking.id,
    title: client?.name || 'Booking',
    start: `${booking.booking_date}T${clock(booking.start_time)}`,
    end: `${booking.booking_date}T${clock(booking.end_time)}`,
    classNames: [`booking-${booking.status}`],
    extendedProps: { status: booking.status },
  }
}

/**
 * @param {string} id
 * @param {string | { reason?: string, advance?: string, refundAmount?: number | string }} input
 */
export async function cancelBooking(id, input) {
  const { supabase, user } = await requireUser()
  const limited = await limitWrite(user.id)
  if (limited) return limited

  const parsed = parseCancel(id, input)
  if (!parsed.ok) return { error: parsed.error }
  const reason = parsed.data.reason
  const handling = parsed.data.advance === 'refunded' ? 'refunded' : 'kept'
  const refundAmount = handling === 'refunded' ? round2(parsed.data.refundAmount) : null
  if (handling === 'refunded' && !(refundAmount > 0)) return { error: 'Enter the refund amount.' }

  if (handling === 'refunded') {
    const { data: booking, error: loadError } = await supabase
      .from('bookings')
      .select('payments(amount, type)')
      .eq('id', id)
      .maybeSingle()
    if (loadError) return { error: friendlyDbError(loadError) }
    const held = advanceHeld(booking?.payments)
    if (held <= 0) return { error: 'This booking has no advance left to refund.' }
    if (refundAmount > held) return { error: 'The refund is larger than the advance still held.' }
  }

  const { error } = await supabase.rpc('cancel_booking', {
    p_id: id,
    p_reason: reason,
    p_advance: handling,
    p_refund: refundAmount,
  })

  const missingNewSignature = error && /cancel_booking/i.test(error.message) && /function/i.test(error.message)
  if (missingNewSignature) {
    const legacy = await supabase.rpc('cancel_booking', { p_id: id, p_reason: reason })
    if (legacy.error) return { error: friendlyDbError(legacy.error) }
    if (handling === 'refunded') {
      const { error: payError } = await supabase.from('payments').insert({
        booking_id: id,
        amount: refundAmount,
        type: 'refund',
        mode: 'other',
        paid_on: studioToday(),
        note: 'Advance refunded when the booking was cancelled',
      })
      if (payError) {
        refreshBookingViews(id)
        return { error: `The booking was cancelled, but the refund was not recorded. ${friendlyDbError(payError)}` }
      }
    }
    refreshBookingViews(id)
    return { ok: true }
  }

  if (error) return { error: friendlyDbError(error) }
  refreshBookingViews(id)
  return { ok: true }
}

/**
 * @param {string} id
 * @param {'confirmed' | 'completed'} status
 */
export async function setBookingStatus(id, status) {
  const { supabase, user, profile } = await requireUser()
  const limited = await limitWrite(user.id)
  if (limited) return limited
  const parsed = parseStatus(id, status)
  if (!parsed.ok) return { error: parsed.error }

  const { data: current, error: loadError } = await supabase
    .from('bookings')
    .select('status')
    .eq('id', parsed.data.id)
    .maybeSingle()
  if (loadError) return { error: friendlyDbError(loadError) }
  if (current?.status === 'cancelled' && profile.role !== 'admin') {
    return { error: 'Only an admin can reopen a cancelled booking.' }
  }

  const { error } = await supabase.rpc('set_booking_status', {
    p_id: parsed.data.id,
    p_status: parsed.data.status,
  })

  if (error) return { error: friendlyDbError(error) }
  refreshBookingViews(parsed.data.id)
  return { ok: true }
}

/** Admins can remove a booking that was created by mistake, including its payments. */
export async function deleteBooking(id) {
  const { supabase, user } = await requireAdmin()
  const limited = await limitWrite(user.id)
  if (limited) return limited
  const parsed = parseRecordId(id)
  if (!parsed.ok) return { error: parsed.error }
  id = parsed.data.id
  const { error: payError } = await supabase.from('payments').delete().eq('booking_id', id)
  if (payError) return { error: friendlyDbError(payError) }

  const { error } = await supabase.from('bookings').delete().eq('id', id)
  if (error) return { error: friendlyDbError(error) }
  refreshBookingViews()
  return { ok: true, deleted: true }
}
