import { notFound } from 'next/navigation'
import { BookingForm } from '@/components/BookingForm'
import { ButtonLink, Notice, PageHeader } from '@/components/ui'
import { requireUser } from '@/lib/auth'
import { clock } from '@/lib/format'
import { manualAmountFromBooking } from '@/lib/pricing'
import { getSettings } from '@/lib/settings'

export const metadata = { title: 'Edit booking' }

/** @param {{ params: Promise<{ id: string }> }} props */
export default async function EditBookingPage({ params }) {
  const { id } = await params
  const { supabase } = await requireUser()
  const settings = await getSettings(supabase)
  const [{ data: booking, error }, clientResult] = await Promise.all([
    supabase
      .from('bookings')
      .select('*, booking_segments(*)')
      .eq('id', id)
      .maybeSingle(),
    supabase.from('clients').select('id, name, phone, email, company, gstin, rate_2cam, rate_3cam').order('name'),
  ])

  let clients = clientResult.data
  let clientError = clientResult.error
  if (clientError && /rate_2cam|rate_3cam/.test(clientError.message)) {
    const fallback = await supabase.from('clients').select('id, name, phone, email, company, gstin').order('name')
    clients = fallback.data
    clientError = fallback.error
  }

  if (error) throw new Error(error.message)
  if (clientError) throw new Error(clientError.message)
  if (!booking) notFound()

  if (booking.status === 'cancelled') {
    return (
      <div className="max-w-xl space-y-4">
        <PageHeader title="This booking is cancelled" description="Reopen it from the booking page before editing. Only an admin can reopen it." />
        <Notice tone="info">{booking.cancel_reason}</Notice>
        <ButtonLink href={`/bookings/${booking.id}`} variant="secondary">Back to booking</ButtonLink>
      </div>
    )
  }

  const segments = [...(booking.booking_segments || [])].sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)))
  const initial = {
    id: booking.id,
    client_id: booking.client_id,
    booking_date: booking.booking_date,
    price_mode: booking.price_mode,
    manual_amount: manualAmountFromBooking(booking),
    manual_price_note: booking.manual_price_note || '',
    gst_applied: booking.gst_applied,
    gst_percent: Number(booking.gst_percent),
    late_night_applied: booking.late_night_applied,
    late_night_charge: booking.late_night_applied ? Number(booking.late_night_charge) : '',
    editing_type: booking.editing_type,
    editing_price: Number(booking.editing_price),
    discount: Number(booking.discount),
    notes: booking.notes || '',
    start_time: clock(booking.start_time),
    end_time: clock(booking.end_time),
    segments: segments.map((segment) => ({
      start_time: clock(segment.start_time),
      end_time: clock(segment.end_time),
      shoot_type: segment.shoot_type,
      camera_setup: segment.shoot_type === 'podcast' ? (segment.camera_setup || '2cam') : '',
      rate_per_hour: Number(segment.rate_per_hour),
    })),
  }

  return (
    <div>
      <PageHeader title="Edit booking" description="Saving stores this price on the booking. Later rate-card changes do not rewrite it. Status and payments stay as they are." />
      <BookingForm clients={clients || []} settings={settings} initial={initial} />
    </div>
  )
}
