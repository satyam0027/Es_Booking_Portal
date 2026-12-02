import Link from 'next/link'
import { DashboardCharts } from '@/components/DashboardCharts'
import { DownloadCsv } from '@/components/DownloadCsv'
import { ButtonLink, EmptyState, PageHeader, Panel, StatusBadge } from '@/components/ui'
import { requireAdmin } from '@/lib/auth'
import { PAYMENT_MODES, SHOOT_TYPES, labelOf } from '@/lib/constants'
import { formatDate, formatMoney, formatTime, firstParam, studioToday } from '@/lib/format'
import { balanceDue } from '@/lib/pricing'
import {
  inclusiveDays,
  monthRange,
  recognizedGross,
  revenueByPeriod,
  sumRecognized,
  utilization,
  weekRange,
} from '@/lib/reports'

export const metadata = { title: 'Dashboard' }

const BOOKING_FIELDS = 'id, booking_date, start_time, end_time, status, total, gst_amount, gst_applied, editing_type, clients(name), booking_segments(shoot_type, camera_setup, start_time, end_time, amount), payments(amount, type, mode, paid_on)'

/**
 * @param {string} iso
 * @param {string} start
 * @param {string} end
 */
function inRange(iso, start, end) {
  return iso >= start && iso <= end
}

/**
 * @param {Map<string, number>} map
 * @param {string} key
 * @param {number} amount
 */
function add(map, key, amount) {
  map.set(key, (map.get(key) || 0) + amount)
}

/** @param {{ searchParams: Promise<Record<string, string | string[] | undefined>> }} props */
export default async function DashboardPage({ searchParams }) {
  const query = await searchParams
  const today = studioToday()
  const week = weekRange(today)
  const month = monthRange(today)
  const from = /^\d{4}-\d{2}-\d{2}$/.test(firstParam(query.from)) ? firstParam(query.from) : month.start
  const to = /^\d{4}-\d{2}-\d{2}$/.test(firstParam(query.to)) ? firstParam(query.to) : month.end
  const rangeStart = from <= to ? from : to
  const rangeEnd = from <= to ? to : from
  const group = ['day', 'month', 'year'].includes(firstParam(query.group)) ? firstParam(query.group) : 'day'
  const spanStart = [rangeStart, month.start, week.start].sort()[0]
  const spanEnd = [rangeEnd, month.end, week.end].sort().at(-1)

  const { supabase } = await requireAdmin()
  const [{ data: ranged, error }, { data: openBookings, error: openError }, { data: modePayments, error: payError }] = await Promise.all([
    supabase.from('bookings').select(BOOKING_FIELDS).gte('booking_date', spanStart).lte('booking_date', spanEnd),
    supabase.from('bookings').select('total, status, payments(amount, type)').neq('status', 'cancelled'),
    supabase.from('payments').select('amount, type, mode, paid_on').gte('paid_on', rangeStart).lte('paid_on', rangeEnd),
  ])

  if (error) throw new Error(error.message)
  if (openError) throw new Error(openError.message)
  if (payError) throw new Error(payError.message)

  const all = ranged || []
  const active = (rows, start, end) => rows.filter((booking) => booking.status !== 'cancelled' && inRange(booking.booking_date, start, end))
  const monthBookings = all.filter((booking) => inRange(booking.booking_date, month.start, month.end))
  const monthRevenue = sumRecognized(monthBookings)
  const outstanding = (openBookings || []).reduce((sum, booking) => {
    const due = balanceDue(booking.total, booking.payments)
    return sum + (due > 0 ? due : 0)
  }, 0)

  const cards = [
    { label: 'Today', value: String(active(all, today, today).length), hint: 'Bookings holding the room today' },
    { label: 'This week', value: String(active(all, week.start, week.end).length), hint: `${formatDate(week.start)} – ${formatDate(week.end)}` },
    { label: 'This month', value: String(active(all, month.start, month.end).length), hint: 'Bookings that are not cancelled' },
    { label: 'Revenue this month', value: formatMoney(monthRevenue.gross), hint: `Net ${formatMoney(monthRevenue.net)} after GST ${formatMoney(monthRevenue.gst)}` },
    { label: 'Outstanding', value: formatMoney(outstanding), hint: 'Still due on bookings that are not cancelled' },
  ]

  const inFilter = all.filter((booking) => inRange(booking.booking_date, rangeStart, rangeEnd))
  const totals = sumRecognized(inFilter)
  const use = utilization(inFilter, inclusiveDays(rangeStart, rangeEnd))
  const periods = revenueByPeriod(inFilter, group)

  const cameraMap = new Map()
  const shootMap = new Map()
  const editingMap = new Map([['Editing', 0], ['No editing', 0]])
  const gstMap = new Map([['With GST', 0], ['Without GST', 0]])
  const clientMap = new Map()

  for (const booking of inFilter) {
    if (booking.status === 'cancelled') {
      const kept = recognizedGross(booking)
      if (kept) add(clientMap, booking.clients?.name || 'Client', kept)
      continue
    }
    add(editingMap, booking.editing_type === 'none' ? 'No editing' : 'Editing', Number(booking.total) || 0)
    add(gstMap, booking.gst_applied ? 'With GST' : 'Without GST', Number(booking.total) || 0)
    add(clientMap, booking.clients?.name || 'Client', recognizedGross(booking))
    for (const segment of booking.booking_segments || []) {
      if (segment.camera_setup === '2cam' || segment.camera_setup === '3cam') {
        add(cameraMap, segment.camera_setup === '3cam' ? '3 camera' : '2 camera', Number(segment.amount) || 0)
      }
      add(shootMap, labelOf(SHOOT_TYPES, segment.shoot_type), Number(segment.amount) || 0)
    }
  }

  const slices = (map) => [...map.entries()].map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))
  const modeMap = new Map()
  for (const payment of modePayments || []) {
    const signed = payment.type === 'refund' ? -Number(payment.amount) : Number(payment.amount)
    add(modeMap, labelOf(PAYMENT_MODES, payment.mode), signed)
  }

  const upcoming = active(all, today, '9999-12-31')
    .sort((a, b) => `${a.booking_date}${a.start_time}`.localeCompare(`${b.booking_date}${b.start_time}`))
    .slice(0, 8)

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Cancelled bookings are left out of revenue, except advances that were kept. Access staff do not see this page."
      />

      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {cards.map((card) => (
          <Panel key={card.label}>
            <p className="text-sm text-muted">{card.label}</p>
            <p className="mt-2 font-display text-2xl tabular-nums break-words sm:text-3xl">{card.value}</p>
            <p className="mt-1 text-xs leading-5 text-muted">{card.hint}</p>
          </Panel>
        ))}
      </div>

      <form method="get" className="mt-5 grid gap-3 rounded-2xl border border-line bg-panel p-4 sm:grid-cols-2 lg:grid-cols-5">
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">From</span>
          <input type="date" name="from" defaultValue={rangeStart} className="w-full rounded-xl border border-line bg-white px-3 py-2.5" />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">To</span>
          <input type="date" name="to" defaultValue={rangeEnd} className="w-full rounded-xl border border-line bg-white px-3 py-2.5" />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">Revenue by</span>
          <select name="group" defaultValue={group} className="w-full rounded-xl border border-line bg-white px-3 py-2.5">
            <option value="day">Day</option>
            <option value="month">Month</option>
            <option value="year">Year</option>
          </select>
        </label>
        <div className="flex flex-wrap items-end gap-2 lg:col-span-2">
          <button type="submit" className="rounded-xl bg-accent px-3.5 py-2.5 text-sm font-medium text-white">Apply</button>
          <Link href="/dashboard" className="rounded-xl px-3 py-2.5 text-sm text-muted">This month</Link>
          <DownloadCsv
            filename="studio-revenue.csv"
            label="Export CSV"
            headers={['Period', 'Gross', 'GST collected', 'Net']}
            rows={periods.map((row) => [row.period, row.gross, row.gst, row.net])}
          />
        </div>
      </form>

      <div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Panel>
          <p className="text-sm text-muted">Gross</p>
          <p className="mt-1 font-display text-xl tabular-nums break-words sm:text-2xl">{formatMoney(totals.gross)}</p>
        </Panel>
        <Panel>
          <p className="text-sm text-muted">GST collected</p>
          <p className="mt-1 font-display text-xl tabular-nums break-words sm:text-2xl">{formatMoney(totals.gst)}</p>
        </Panel>
        <Panel>
          <p className="text-sm text-muted">Net</p>
          <p className="mt-1 font-display text-xl tabular-nums break-words sm:text-2xl">{formatMoney(totals.net)}</p>
        </Panel>
        <Panel>
          <p className="text-sm text-muted">Studio utilization</p>
          <p className="mt-1 font-display text-xl tabular-nums sm:text-2xl">{Math.round(use.ratio * 100)}%</p>
          <p className="mt-1 text-xs text-muted">{use.booked}h booked of {use.available}h available</p>
        </Panel>
      </div>

      <DashboardCharts
        periods={periods}
        cameras={slices(cameraMap)}
        shoots={slices(shootMap)}
        editing={slices(editingMap)}
        gstSplit={slices(gstMap)}
        modes={slices(modeMap)}
        clients={slices(clientMap).sort((a, b) => b.value - a.value).slice(0, 8)}
      />

      <section className="mt-5">
        <h2 className="mb-3 font-display text-2xl">Coming up</h2>
        {upcoming.length === 0 ? <EmptyState title="No upcoming bookings" /> : (
          <div className="grid gap-3">
            {upcoming.map((booking) => (
              <Link key={booking.id} href={`/bookings/${booking.id}`} className="rounded-2xl border border-line bg-panel px-4 py-3 hover:border-accent/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{booking.clients?.name}</p>
                  <StatusBadge status={booking.status} />
                </div>
                <p className="mt-1 text-sm text-muted">
                  {formatDate(booking.booking_date)} · {formatTime(booking.start_time)}–{formatTime(booking.end_time)}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>
      <div className="mt-4">
        <ButtonLink href="/bookings" variant="secondary">All bookings</ButtonLink>
      </div>
    </div>
  )
}
