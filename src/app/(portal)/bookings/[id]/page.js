import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BookingActions } from '@/components/BookingActions'
import { DeletePaymentButton, PaymentForm } from '@/components/PaymentForm'
import { PriceSummary } from '@/components/PriceSummary'
import { ButtonLink, PageHeader, Panel, PaymentBadge, StatusBadge } from '@/components/ui'
import { requireUser } from '@/lib/auth'
import { AUDIT_LABELS, CAMERA_SETUPS, PAYMENT_MODES, PAYMENT_TYPES, SHOOT_TYPES, labelOf } from '@/lib/constants'
import { clock, formatDate, formatDateTime, formatHours, formatMoney, formatTime, studioToday } from '@/lib/format'
import { balanceDue, hoursBetween, manualAmountFromBooking, netPaid, paymentStatus } from '@/lib/pricing'
import { advanceHeld } from '@/lib/reports'

/** @param {{ params: Promise<{ id: string }> }} props */
export default async function BookingDetailPage({ params }) {
  const { id } = await params
  const { supabase, profile } = await requireUser()
  const { data: booking, error } = await supabase
    .from('bookings')
    .select('*, clients(id, name, phone, email, company, gstin), booking_segments(*), payments(*, profiles(name))')
    .eq('id', id)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!booking) notFound()

  const segments = [...(booking.booking_segments || [])].sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)))
  const payments = [...(booking.payments || [])].sort((a, b) => String(b.paid_on).localeCompare(String(a.paid_on)))
  const segmentSum = segments.reduce((sum, segment) => sum + Number(segment.amount), 0)
  const priced = {
    segmentSum,
    manualAmount: manualAmountFromBooking(booking),
    editing: booking.editing_type === 'none' ? 0 : Number(booking.editing_price),
    late: booking.late_night_applied ? Number(booking.late_night_charge) : 0,
    discount: Number(booking.discount),
    subtotal: Number(booking.subtotal),
    gstPercent: Number(booking.gst_percent),
    gstAmount: Number(booking.gst_amount),
    total: Number(booking.total),
  }
  const paid = netPaid(payments)
  const balance = balanceDue(booking.total, payments)
  const payStatus = paymentStatus(booking.total, payments)
  const heldAdvance = advanceHeld(payments)

  let audit = []
  if (profile.role === 'admin') {
    const { data } = await supabase
      .from('audit_log')
      .select('id, action, details, created_at, profiles(name)')
      .eq('booking_id', id)
      .order('created_at', { ascending: false })
      .limit(20)
    audit = data || []
  }

  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-5">
        <PageHeader
          title={booking.clients?.name || 'Booking'}
          description={[booking.clients?.company, booking.clients?.phone, booking.clients?.email].filter(Boolean).join(' · ')}
          action={booking.status === 'cancelled' ? null : <ButtonLink href={`/bookings/${booking.id}/edit`} variant="secondary">Edit</ButtonLink>}
        />

        <Panel>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={booking.status} />
            <PaymentBadge status={payStatus} />
            <span className="text-sm text-muted">{formatDate(booking.booking_date)}</span>
            <span className="text-sm text-muted">{formatTime(booking.start_time)} – {formatTime(booking.end_time)}</span>
          </div>
          {booking.clients?.gstin ? <p className="mt-2 text-sm text-muted">GSTIN {booking.clients.gstin}</p> : null}
          {booking.status === 'cancelled' ? (
            <p className="mt-3 text-sm leading-6">
              Cancelled {booking.cancelled_at ? formatDateTime(booking.cancelled_at) : ''}. {booking.cancel_reason}
            </p>
          ) : null}
          {booking.notes ? <p className="mt-3 whitespace-pre-wrap text-sm leading-6">{booking.notes}</p> : null}
        </Panel>

        <Panel>
          <h2 className="mb-3 font-medium">Segments</h2>
          <div className="grid gap-3">
            {segments.map((segment) => (
              <div key={segment.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3 last:border-0 last:pb-0">
                <div>
                  <p className="text-sm font-medium">
                    {formatTime(segment.start_time)} – {formatTime(segment.end_time)}
                    <span className="font-normal text-muted"> · {formatHours(hoursBetween(clock(segment.start_time), clock(segment.end_time)))}</span>
                  </p>
                  <p className="text-sm text-muted">
                    {labelOf(SHOOT_TYPES, segment.shoot_type)} · {labelOf(CAMERA_SETUPS, segment.camera_setup)} · {formatMoney(segment.rate_per_hour)}/hr
                  </p>
                </div>
                <p className="text-sm tabular-nums">{formatMoney(segment.amount)}</p>
              </div>
            ))}
          </div>
        </Panel>

        <Panel>
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 className="font-medium">Payments</h2>
            <p className="text-sm text-muted">Received {formatMoney(paid)}</p>
          </div>
          {payments.length === 0 ? <p className="mb-4 text-sm text-muted">Nothing recorded yet.</p> : (
            <div className="mb-5 grid gap-3">
              {payments.map((payment) => (
                <div key={payment.id} className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3 last:border-0">
                  <div>
                    <p className="text-sm font-medium">
                      {labelOf(PAYMENT_TYPES, payment.type)} · {labelOf(PAYMENT_MODES, payment.mode)}
                    </p>
                    <p className="text-sm text-muted">
                      {formatDate(payment.paid_on)}
                      {payment.reference ? ` · ${payment.reference}` : ''}
                      {payment.profiles?.name ? ` · ${payment.profiles.name}` : ''}
                    </p>
                    {payment.note ? <p className="mt-1 text-sm">{payment.note}</p> : null}
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium tabular-nums">
                      {payment.type === 'refund' ? '−' : ''}{formatMoney(payment.amount)}
                    </p>
                    {profile.role === 'admin' ? (
                      <div className="mt-1">
                        <DeletePaymentButton paymentId={payment.id} bookingId={booking.id} />
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
          <PaymentForm
            bookings={[{ id: booking.id, label: 'This booking' }]}
            bookingId={booking.id}
            defaultPaidOn={studioToday()}
          />
        </Panel>

        {profile.role === 'admin' && audit.length > 0 ? (
          <Panel>
            <h2 className="mb-3 font-medium">Activity</h2>
            <ol className="space-y-3">
              {audit.map((entry) => (
                <li key={entry.id} className="text-sm">
                  <p className="font-medium">{AUDIT_LABELS[entry.action] || entry.action}</p>
                  <p className="text-muted">
                    {formatDateTime(entry.created_at)}
                    {entry.profiles?.name ? ` · ${entry.profiles.name}` : ''}
                    {entry.details?.total != null ? ` · ${formatMoney(entry.details.total)}` : ''}
                  </p>
                </li>
              ))}
            </ol>
          </Panel>
        ) : null}
      </div>

      <aside className="space-y-5 lg:sticky lg:top-6 lg:self-start">
        <Panel>
          <PriceSummary priced={priced} priceMode={booking.price_mode} gstApplied={booking.gst_applied} />
          {booking.price_mode === 'manual' && booking.manual_price_note ? (
            <p className="mt-3 text-sm leading-6 text-muted">{booking.manual_price_note}</p>
          ) : null}
          <p className={`mt-4 text-sm font-medium ${balance > 0 ? 'text-warn' : 'text-good'}`}>
            {balance > 0 ? `Due ${formatMoney(balance)}` : balance < 0 ? `Overpaid ${formatMoney(Math.abs(balance))}` : 'Settled'}
          </p>
        </Panel>
        <Panel>
          <BookingActions
            id={booking.id}
            status={booking.status}
            isAdmin={profile.role === 'admin'}
            advanceHeld={heldAdvance}
          />
          <p className="mt-4 text-sm">
            <Link href="/bookings" className="text-muted underline-offset-2 hover:underline">All bookings</Link>
          </p>
        </Panel>
      </aside>
    </div>
  )
}
