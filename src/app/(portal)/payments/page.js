import Link from 'next/link'
import { PaymentForm } from '@/components/PaymentForm'
import { EmptyState, PageHeader, Panel } from '@/components/ui'
import { requireUser } from '@/lib/auth'
import { PAYMENT_MODES, PAYMENT_TYPES, labelOf } from '@/lib/constants'
import { formatDate, formatMoney, formatTime, firstParam, studioToday } from '@/lib/format'
import { balanceDue, round2 } from '@/lib/pricing'

export const metadata = { title: 'Payments' }

/** @param {{ searchParams: Promise<Record<string, string | string[] | undefined>> }} props */
export default async function PaymentsPage({ searchParams }) {
  const query = await searchParams
  const from = firstParam(query.from)
  const to = firstParam(query.to)
  const type = firstParam(query.type)
  const { supabase, profile } = await requireUser()

  let request = supabase
    .from('payments')
    .select('id, amount, type, mode, paid_on, reference, note, booking_id, bookings(booking_date, start_time, clients(name))')
    .order('paid_on', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(200)

  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) request = request.gte('paid_on', from)
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) request = request.lte('paid_on', to)
  if (PAYMENT_TYPES.some((item) => item.value === type)) request = request.eq('type', type)

  const [{ data: payments, error }, { data: bookingRows, error: bookingError }] = await Promise.all([
    request,
    supabase
      .from('bookings')
      .select('id, booking_date, start_time, status, total, clients(name), payments(amount, type)')
      .order('booking_date', { ascending: false })
      .limit(200),
  ])

  if (error) throw new Error(error.message)
  if (bookingError) throw new Error(bookingError.message)

  const rows = payments || []
  const collected = profile.role === 'admin'
    ? round2(rows.reduce((sum, payment) => sum + (payment.type === 'refund' ? -Number(payment.amount) : Number(payment.amount)), 0))
    : null

  const bookingOptions = (bookingRows || []).map((booking) => {
    const balance = balanceDue(booking.total, booking.payments)
    return {
      id: booking.id,
      label: `${formatDate(booking.booking_date)} · ${booking.clients?.name || 'Client'} · ${balance > 0 ? `due ${formatMoney(balance)}` : booking.status}`,
    }
  })

  return (
    <div>
      <PageHeader
        title="Payments"
        description="Advances, settlements, and refunds. Record the amount that actually moved."
      />

      {collected != null ? (
        <p className="mb-5 rounded-2xl border border-line bg-panel px-4 py-3 text-sm">
          Collected in this list: <span className="font-medium tabular-nums">{formatMoney(collected)}</span>
          <span className="text-muted"> · refunds are subtracted. This total is visible to admins only.</span>
        </p>
      ) : null}

      <Panel className="mb-5">
        <h2 className="mb-4 font-medium">Record a payment</h2>
        <PaymentForm bookings={bookingOptions} defaultPaidOn={studioToday()} />
      </Panel>

      <form method="get" className="mb-5 grid gap-3 rounded-2xl border border-line bg-panel p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">From</span>
          <input type="date" name="from" defaultValue={from} className="w-full rounded-xl border border-line bg-white px-3 py-2.5" />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">To</span>
          <input type="date" name="to" defaultValue={to} className="w-full rounded-xl border border-line bg-white px-3 py-2.5" />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">Type</span>
          <select name="type" defaultValue={type} className="w-full rounded-xl border border-line bg-white px-3 py-2.5">
            <option value="">Any</option>
            {PAYMENT_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <div className="flex items-end gap-2">
          <button type="submit" className="rounded-xl bg-accent px-3.5 py-2.5 text-sm font-medium text-white">Filter</button>
          <Link href="/payments" className="rounded-xl px-3 py-2.5 text-sm text-muted">Clear</Link>
        </div>
      </form>

      {rows.length === 0 ? <EmptyState title="No payments in this view" /> : (
        <div className="grid gap-3">
          {rows.map((payment) => (
            <Panel key={payment.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">
                    <Link href={`/bookings/${payment.booking_id}`} className="underline-offset-2 hover:underline">
                      {payment.bookings?.clients?.name || 'Booking'}
                    </Link>
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    {formatDate(payment.bookings?.booking_date)}
                    {payment.bookings?.start_time ? ` · ${formatTime(payment.bookings.start_time)}` : ''}
                    {' · '}
                    {labelOf(PAYMENT_TYPES, payment.type)} · {labelOf(PAYMENT_MODES, payment.mode)}
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    Paid {formatDate(payment.paid_on)}
                    {payment.reference ? ` · ${payment.reference}` : ''}
                  </p>
                  {payment.note ? <p className="mt-2 text-sm">{payment.note}</p> : null}
                </div>
                <p className="font-medium tabular-nums">
                  {payment.type === 'refund' ? '−' : ''}{formatMoney(payment.amount)}
                </p>
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  )
}
