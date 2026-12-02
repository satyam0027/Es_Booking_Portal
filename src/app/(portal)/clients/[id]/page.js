import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PageHeader, Panel, PaymentBadge, StatusBadge } from '@/components/ui'
import { requireUser } from '@/lib/auth'
import { PAYMENT_MODES, PAYMENT_TYPES, labelOf } from '@/lib/constants'
import { formatDate, formatMoney, formatTime } from '@/lib/format'
import { balanceDue, paymentStatus } from '@/lib/pricing'

/** @param {{ params: Promise<{ id: string }> }} props */
export default async function ClientDetailPage({ params }) {
  const { id } = await params
  const { supabase } = await requireUser()
  const { data: client, error } = await supabase
    .from('clients')
    .select('*, bookings(id, booking_date, start_time, end_time, status, total, gst_applied, payments(id, amount, type, mode, paid_on, reference, note))')
    .eq('id', id)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!client) notFound()

  const bookings = [...(client.bookings || [])].sort((a, b) => String(b.booking_date).localeCompare(String(a.booking_date)))
  const payments = bookings.flatMap((booking) => (booking.payments || []).map((payment) => ({ ...payment, booking })))
    .sort((a, b) => String(b.paid_on).localeCompare(String(a.paid_on)))

  return (
    <div className="space-y-5">
      <PageHeader
        title={client.name}
        description={[client.company, client.phone, client.email, client.gstin ? `GSTIN ${client.gstin}` : ''].filter(Boolean).join(' · ')}
        action={<Link href="/clients" className="text-sm text-muted">All clients</Link>}
      />
      {(client.rate_2cam != null || client.rate_3cam != null) ? (
        <p className="text-sm text-muted">
          Special rates
          {client.rate_2cam != null ? ` · 2 camera ${formatMoney(client.rate_2cam)}/hr` : ''}
          {client.rate_3cam != null ? ` · 3 camera ${formatMoney(client.rate_3cam)}/hr` : ''}
        </p>
      ) : null}
      {client.notes ? <p className="text-sm leading-6">{client.notes}</p> : null}

      <Panel>
        <h2 className="mb-3 font-medium">Bookings</h2>
        {bookings.length === 0 ? <p className="text-sm text-muted">No bookings yet.</p> : (
          <div className="grid gap-3">
            {bookings.map((booking) => (
              <Link key={booking.id} href={`/bookings/${booking.id}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3 last:border-0">
                <div>
                  <p className="text-sm font-medium">{formatDate(booking.booking_date)} · {formatTime(booking.start_time)}–{formatTime(booking.end_time)}</p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <StatusBadge status={booking.status} />
                    <PaymentBadge status={paymentStatus(booking.total, booking.payments)} />
                  </div>
                </div>
                <div className="text-sm tabular-nums">
                  <p>{formatMoney(booking.total)}</p>
                  <p className="text-muted">Due {formatMoney(Math.max(0, balanceDue(booking.total, booking.payments)))}</p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </Panel>

      <Panel>
        <h2 className="mb-3 font-medium">Payments</h2>
        {payments.length === 0 ? <p className="text-sm text-muted">Nothing recorded yet.</p> : (
          <div className="grid gap-3">
            {payments.map((payment) => (
              <div key={payment.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3 text-sm last:border-0">
                <div>
                  <p className="font-medium">{labelOf(PAYMENT_TYPES, payment.type)} · {labelOf(PAYMENT_MODES, payment.mode)}</p>
                  <p className="text-muted">
                    Received {formatDate(payment.paid_on)} · booking {formatDate(payment.booking.booking_date)}
                    {payment.reference ? ` · ${payment.reference}` : ''}
                  </p>
                </div>
                <p className="tabular-nums">{payment.type === 'refund' ? '−' : ''}{formatMoney(payment.amount)}</p>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  )
}
