import { CalendarView } from '@/components/CalendarView'
import { ButtonLink, PageHeader } from '@/components/ui'
import { requireUser } from '@/lib/auth'
import { clock, pad, studioToday } from '@/lib/format'
import { getSettings } from '@/lib/settings'

export const metadata = { title: 'Calendar' }

/**
 * @param {string} iso
 * @param {number} days
 */
function shiftIso(iso, days) {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * @param {object} booking
 */
function toEvent(booking) {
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

export default async function CalendarPage() {
  const { supabase } = await requireUser()
  const settings = await getSettings(supabase)
  const today = studioToday()
  const { data, error } = await supabase
    .from('bookings')
    .select('id, booking_date, start_time, end_time, status, clients(name)')
    .gte('booking_date', shiftIso(today, -14))
    .lte('booking_date', shiftIso(today, 21))
    .order('start_time', { ascending: true })

  if (error) throw new Error(error.message)

  return (
    <div>
      <PageHeader
        title="Calendar"
        description={`One studio room, ${settings.open_time}–${settings.close_time}. Click an empty hour to book it. Click a booking to open it. A cancelled booking stays visible and does not block that hour.`}
        action={<ButtonLink href="/bookings/new">New booking</ButtonLink>}
      />
      <ul className="mb-4 flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <li className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-blue-600" /> Confirmed</li>
        <li className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-good" /> Completed</li>
        <li className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-stone-300" /> <span className="line-through text-muted">Cancelled</span></li>
      </ul>
      <CalendarView settings={settings} initialEvents={(data || []).map(toEvent)} />
    </div>
  )
}
