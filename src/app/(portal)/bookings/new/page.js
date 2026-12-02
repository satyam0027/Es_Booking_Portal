import { BookingForm } from '@/components/BookingForm'
import { PageHeader } from '@/components/ui'
import { requireUser } from '@/lib/auth'
import { clock, firstParam, studioToday, timeToMinutes } from '@/lib/format'
import { getSettings } from '@/lib/settings'

export const metadata = { title: 'New booking' }

/**
 * @param {string} value
 * @param {string} fallback
 * @param {object} settings
 */
function hourParam(value, fallback, settings) {
  const parsed = clock(value)
  const minutes = timeToMinutes(parsed)
  const open = timeToMinutes(settings.open_time)
  const close = timeToMinutes(settings.close_time)
  if (minutes == null || minutes % 60 !== 0 || minutes < open || minutes > close) return clock(fallback)
  return parsed
}

/** @param {{ searchParams: Promise<{ date?: string | string[], start?: string | string[], end?: string | string[] }> }} props */
export default async function NewBookingPage({ searchParams }) {
  const query = await searchParams
  const requested = firstParam(query.date)
  const date = /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : studioToday()
  const { supabase } = await requireUser()
  const settings = await getSettings(supabase)
  let { data: clients, error } = await supabase
    .from('clients')
    .select('id, name, phone, email, company, gstin, rate_2cam, rate_3cam')
    .order('name')
  if (error && /rate_2cam|rate_3cam/.test(error.message)) {
    const fallback = await supabase.from('clients').select('id, name, phone, email, company, gstin').order('name')
    clients = fallback.data
    error = fallback.error
  }
  if (error) throw new Error(error.message)

  const start = hourParam(firstParam(query.start), settings.open_time, settings)
  const end = hourParam(firstParam(query.end), settings.close_time, settings)

  return (
    <div>
      <PageHeader
        title="New booking"
        description="The booked hours start as one segment. Split them when an hour needs its own shoot type or rate."
      />
      <BookingForm clients={clients || []} settings={settings} date={date} start={start} end={end} />
    </div>
  )
}
