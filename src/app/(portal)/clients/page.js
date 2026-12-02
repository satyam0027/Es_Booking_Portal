import Link from 'next/link'
import { ClientsWorkspace } from '@/components/ClientsWorkspace'
import { Notice, PageHeader } from '@/components/ui'
import { requireUser } from '@/lib/auth'
import { firstParam } from '@/lib/format'
import { balanceDue } from '@/lib/pricing'
import { orIlike } from '@/lib/search'

export const metadata = { title: 'Clients' }

/** @param {{ searchParams: Promise<{ q?: string | string[] }> }} props */
export default async function ClientsPage({ searchParams }) {
  const query = await searchParams
  const q = firstParam(query.q).trim()
  const { supabase } = await requireUser()

  let request = supabase
    .from('clients')
    .select('id, name, phone, email, company, gstin, notes, rate_2cam, rate_3cam, bookings(total, status, payments(amount, type))')
    .order('name')
  const filter = orIlike(['name', 'phone', 'email', 'company', 'gstin'], q)
  if (filter) request = request.or(filter)

  let { data, error } = await request
  let ratesPending = false
  if (error && /rate_2cam|rate_3cam/.test(error.message)) {
    ratesPending = true
    let fallback = supabase
      .from('clients')
      .select('id, name, phone, email, company, gstin, notes, bookings(total, status, payments(amount, type))')
      .order('name')
    if (filter) fallback = fallback.or(filter)
    const retried = await fallback
    data = retried.data
    error = retried.error
  }
  if (error) throw new Error(error.message)

  const clients = (data || []).map((client) => {
    const bookings = client.bookings || []
    const active = bookings.filter((booking) => booking.status !== 'cancelled')
    return {
      ...client,
      bookingCount: bookings.length,
      billed: active.reduce((sum, booking) => sum + Number(booking.total || 0), 0),
      outstanding: active.reduce((sum, booking) => {
        const due = balanceDue(booking.total, booking.payments)
        return sum + (due > 0 ? due : 0)
      }, 0),
    }
  })

  return (
    <div>
      <PageHeader
        title="Clients"
        description="People and companies the studio books. GSTIN is stored for invoices, not for a payment gateway."
      />
      {ratesPending ? (
        <div className="mb-4">
          <Notice>Special client rates are waiting on supabase/migrations/20261123180000_ops.sql. Run it in the Supabase SQL editor, then reload.</Notice>
        </div>
      ) : null}
      <form method="get" className="mb-5 flex flex-col gap-2 sm:flex-row">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search name, phone, company, GSTIN"
          className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm sm:max-w-md"
        />
        <button type="submit" className="rounded-xl bg-ink px-4 py-2.5 text-sm font-medium text-white">Search</button>
        {q ? <Link href="/clients" className="self-center text-sm text-muted">Clear</Link> : null}
      </form>
      <ClientsWorkspace clients={clients} />
    </div>
  )
}
