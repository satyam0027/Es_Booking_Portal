'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { saveClient } from '@/app/actions/clients'
import Link from 'next/link'
import { Button, EmptyState, Notice, Panel, TextAreaField, TextField } from '@/components/ui'
import { formatMoney } from '@/lib/format'

const empty = { name: '', phone: '', email: '', company: '', gstin: '', notes: '', rate_2cam: '', rate_3cam: '' }

/** @param {{ clients: object[] }} props */
export function ClientsWorkspace({ clients }) {
  return (
    <div className="space-y-5">
      <ClientForm />
      {clients.length === 0 ? (
        <EmptyState title="No clients yet">Add the first client above, then they can be booked.</EmptyState>
      ) : (
        <div className="grid gap-3">
          {clients.map((client) => (
            <ClientCard key={client.id} client={client} />
          ))}
        </div>
      )}
    </div>
  )
}

/** @param {{ client?: object }} props */
function ClientForm({ client }) {
  const router = useRouter()
  const [values, setValues] = useState(client ? {
    id: client.id,
    name: client.name || '',
    phone: client.phone || '',
    email: client.email || '',
    company: client.company || '',
    gstin: client.gstin || '',
    notes: client.notes || '',
    rate_2cam: client.rate_2cam ?? '',
    rate_3cam: client.rate_3cam ?? '',
  } : empty)
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  function patch(partial) {
    setValues((current) => ({ ...current, ...partial }))
  }

  function onSubmit(event) {
    event.preventDefault()
    setError('')
    startTransition(async () => {
      const result = await saveClient(values)
      if (result?.error) {
        setError(result.error)
        return
      }
      if (!client) setValues(empty)
      router.refresh()
    })
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
      {error ? <div className="sm:col-span-2"><Notice>{error}</Notice></div> : null}
      <TextField label="Name" value={values.name} onChange={(event) => patch({ name: event.target.value })} required />
      <TextField label="Phone" value={values.phone} onChange={(event) => patch({ phone: event.target.value })} />
      <TextField label="Email" type="email" value={values.email} onChange={(event) => patch({ email: event.target.value })} />
      <TextField label="Company" value={values.company} onChange={(event) => patch({ company: event.target.value })} />
      <TextField
        label="GSTIN"
        value={values.gstin}
        onChange={(event) => patch({ gstin: event.target.value.toUpperCase() })}
        maxLength={15}
        hint="Optional. 15 characters."
      />
      <TextField
        label="2-camera rate"
        type="number"
        min="0"
        step="0.01"
        value={values.rate_2cam}
        onChange={(event) => patch({ rate_2cam: event.target.value })}
        hint="Optional. Fills new segment rates for this client."
      />
      <TextField
        label="3-camera rate"
        type="number"
        min="0"
        step="0.01"
        value={values.rate_3cam}
        onChange={(event) => patch({ rate_3cam: event.target.value })}
        hint="Optional. Used when a podcast segment is 3 camera."
      />
      <div className="sm:col-span-2">
        <TextAreaField label="Notes" value={values.notes} onChange={(event) => patch({ notes: event.target.value })} />
      </div>
      <div>
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : client ? 'Save client' : 'Add client'}</Button>
      </div>
    </form>
  )
}

function ClientCard({ client }) {
  const [editing, setEditing] = useState(false)
  return (
    <Panel>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-medium">{client.name}</h2>
          <p className="mt-1 text-sm text-muted">
            {[client.company, client.phone, client.email].filter(Boolean).join(' · ') || 'No contact details yet'}
          </p>
          {client.gstin ? <p className="mt-1 text-xs text-muted">GSTIN {client.gstin}</p> : null}
          <p className="mt-2 text-sm text-muted">
            {client.bookingCount || 0} bookings · billed {formatMoney(client.billed || 0)} · due {formatMoney(client.outstanding || 0)}
          </p>
          {(client.rate_2cam != null || client.rate_3cam != null) ? (
            <p className="mt-1 text-xs text-muted">
              Special rate {client.rate_2cam != null ? `2 cam ${formatMoney(client.rate_2cam)}` : '2 cam studio rate'}
              {' · '}
              {client.rate_3cam != null ? `3 cam ${formatMoney(client.rate_3cam)}` : '3 cam studio rate'}
            </p>
          ) : null}
          {client.notes ? <p className="mt-2 text-sm leading-6">{client.notes}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/clients/${client.id}`} className="inline-flex items-center rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm font-medium">History</Link>
          <Button type="button" variant="secondary" onClick={() => setEditing((current) => !current)}>
            {editing ? 'Close' : 'Edit'}
          </Button>
        </div>
      </div>
      {editing ? (
        <div className="mt-4 border-t border-line pt-4">
          <ClientForm client={client} />
        </div>
      ) : null}
    </Panel>
  )
}
