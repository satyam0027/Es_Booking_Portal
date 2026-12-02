import Link from 'next/link'
import { DownloadCsv } from '@/components/DownloadCsv'
import { ButtonLink, EmptyState, PageHeader, Panel, PaymentBadge, StatusBadge } from '@/components/ui'
import { requireUser } from '@/lib/auth'
import { BOOKING_STATUSES, CAMERA_SETUPS, PAYMENT_STATUSES, SHOOT_TYPES, labelOf } from '@/lib/constants'
import { formatDate, formatMoney, formatTime, firstParam } from '@/lib/format'
import { balanceDue, paymentStatus } from '@/lib/pricing'
import { orIlike } from '@/lib/search'

export const metadata = { title: 'Bookings' }

/**
 * @param {object} booking
 * @param {{ gst: string, shoot: string, payment: string }} filters
 */
function matches(booking, filters) {
  if (filters.gst === 'yes' && !booking.gst_applied) return false
  if (filters.gst === 'no' && booking.gst_applied) return false
  if (filters.shoot && !(booking.booking_segments || []).some((segment) => segment.shoot_type === filters.shoot)) return false
  if (filters.payment && paymentStatus(booking.total, booking.payments) !== filters.payment) return false
  return true
}

/** @param {{ searchParams: Promise<Record<string, string | string[] | undefined>> }} props */
export default async function BookingsPage({ searchParams }) {
  const query = await searchParams
  const q = firstParam(query.q).trim()
  const status = firstParam(query.status)
  const from = firstParam(query.from)
  const to = firstParam(query.to)
  const gst = firstParam(query.gst)
  const shoot = firstParam(query.shoot)
  const payment = firstParam(query.payment)
  const { supabase } = await requireUser()

  let clientIds = null
  const clientFilter = orIlike(['name'], q)
  if (clientFilter) {
    const { data: matched, error } = await supabase.from('clients').select('id').or(clientFilter)
    if (error) throw new Error(error.message)
    clientIds = (matched || []).map((client) => client.id)
  }

  let request = supabase
    .from('bookings')
    .select('id, booking_date, start_time, end_time, status, total, gst_applied, clients(name, company), booking_segments(shoot_type, camera_setup), payments(amount, type)')
    .order('booking_date', { ascending: false })
    .order('start_time', { ascending: false })
    .limit(500)

  if (BOOKING_STATUSES.some((item) => item.value === status)) request = request.eq('status', status)
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) request = request.gte('booking_date', from)
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) request = request.lte('booking_date', to)
  if (gst === 'yes') request = request.eq('gst_applied', true)
  if (gst === 'no') request = request.eq('gst_applied', false)
  if (clientIds) request = request.in('client_id', clientIds.length ? clientIds : ['00000000-0000-0000-0000-000000000000'])

  const { data, error } = await request
  if (error) throw new Error(error.message)

  const filters = { gst, shoot, payment }
  const bookings = (data || []).filter((booking) => matches(booking, filters))
  const csvRows = bookings.map((booking) => {
    const balance = balanceDue(booking.total, booking.payments)
    const types = [...new Set((booking.booking_segments || []).map((segment) => labelOf(SHOOT_TYPES, segment.shoot_type)))]
    return [
      booking.booking_date,
      formatTime(booking.start_time),
      formatTime(booking.end_time),
      booking.clients?.name || '',
      labelOf(BOOKING_STATUSES, booking.status),
      labelOf(PAYMENT_STATUSES, paymentStatus(booking.total, booking.payments)),
      types.join(', '),
      booking.gst_applied ? 'Yes' : 'No',
      booking.total,
      balance,
    ]
  })

  return (
    <div>
      <PageHeader
        title="Bookings"
        description="Confirmed, completed, and cancelled studio sessions."
        action={<ButtonLink href="/bookings/new">New booking</ButtonLink>}
      />

      <form method="get" className="mb-5 grid gap-3 rounded-2xl border border-line bg-panel p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-sm sm:col-span-2">
          <span className="mb-1.5 block font-medium">Client</span>
          <input name="q" defaultValue={q} placeholder="Search by client name" className="w-full rounded-xl border border-line bg-white px-3 py-2.5" />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">Status</span>
          <select name="status" defaultValue={status} className="w-full rounded-xl border border-line bg-white px-3 py-2.5">
            <option value="">Any</option>
            {BOOKING_STATUSES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">Payment</span>
          <select name="payment" defaultValue={payment} className="w-full rounded-xl border border-line bg-white px-3 py-2.5">
            <option value="">Any</option>
            {PAYMENT_STATUSES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">From</span>
          <input type="date" name="from" defaultValue={from} className="w-full rounded-xl border border-line bg-white px-3 py-2.5" />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">To</span>
          <input type="date" name="to" defaultValue={to} className="w-full rounded-xl border border-line bg-white px-3 py-2.5" />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">Shoot type</span>
          <select name="shoot" defaultValue={shoot} className="w-full rounded-xl border border-line bg-white px-3 py-2.5">
            <option value="">Any</option>
            {SHOOT_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">GST</span>
          <select name="gst" defaultValue={gst} className="w-full rounded-xl border border-line bg-white px-3 py-2.5">
            <option value="">Any</option>
            <option value="yes">With GST</option>
            <option value="no">Without GST</option>
          </select>
        </label>
        <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-4">
          <button type="submit" className="rounded-xl bg-accent px-3.5 py-2.5 text-sm font-medium text-white">Filter</button>
          <Link href="/bookings" className="rounded-xl px-3 py-2.5 text-sm text-muted">Clear</Link>
          <DownloadCsv
            filename="bookings.csv"
            label="Export CSV"
            headers={['Date', 'Start', 'End', 'Client', 'Status', 'Payment', 'Shoot', 'GST', 'Total', 'Balance due']}
            rows={csvRows}
          />
        </div>
      </form>

      {bookings.length === 0 ? (
        <EmptyState title="No bookings match">Try another filter, or create a booking.</EmptyState>
      ) : (
        <div className="grid gap-3">
          {bookings.map((booking) => {
            const balance = balanceDue(booking.total, booking.payments)
            const payStatus = paymentStatus(booking.total, booking.payments)
            const types = [...new Set((booking.booking_segments || []).map((segment) => labelOf(SHOOT_TYPES, segment.shoot_type)))]
            const cameras = [...new Set((booking.booking_segments || []).map((segment) => labelOf(CAMERA_SETUPS, segment.camera_setup)).filter((label) => label && label !== '—'))]
            const cancelled = booking.status === 'cancelled'
            return (
              <Link key={booking.id} href={`/bookings/${booking.id}`}>
                <Panel className={`transition hover:border-accent/40 ${cancelled ? 'opacity-70' : ''}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className={`font-medium ${cancelled ? 'text-muted line-through' : ''}`}>{booking.clients?.name || 'Client'}</h2>
                        <StatusBadge status={booking.status} />
                        <PaymentBadge status={payStatus} />
                      </div>
                      <p className="mt-1 text-sm text-muted">
                        {formatDate(booking.booking_date)} · {formatTime(booking.start_time)}–{formatTime(booking.end_time)}
                      </p>
                      <p className="mt-1 text-sm text-muted">
                        {[booking.clients?.company, types.join(', '), cameras.join(', '), booking.gst_applied ? 'GST' : 'No GST'].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <div className="text-left sm:text-right">
                      <p className="font-medium tabular-nums">{formatMoney(booking.total)}</p>
                      <p className={`text-sm ${balance > 0 ? 'text-warn' : 'text-muted'}`}>
                        {balance > 0 ? `Due ${formatMoney(balance)}` : balance < 0 ? `Overpaid ${formatMoney(Math.abs(balance))}` : 'Settled'}
                      </p>
                    </div>
                  </div>
                </Panel>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
