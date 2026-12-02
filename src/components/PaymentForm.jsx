'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { deletePayment, recordPayment } from '@/app/actions/payments'
import { Button, Notice, SelectField, TextAreaField, TextField } from '@/components/ui'
import { PAYMENT_MODES, PAYMENT_TYPES } from '@/lib/constants'

/**
 * @param {object} props
 * @param {{ id: string, label: string }[]} props.bookings
 * @param {string} [props.bookingId]
 * @param {string} props.defaultPaidOn
 */
export function PaymentForm({ bookings, bookingId, defaultPaidOn }) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()
  const [values, setValues] = useState({
    booking_id: bookingId || '',
    amount: '',
    type: 'payment',
    mode: 'upi',
    paid_on: defaultPaidOn,
    reference: '',
    note: '',
  })

  function patch(partial) {
    setValues((current) => ({ ...current, ...partial }))
  }

  function onSubmit(event) {
    event.preventDefault()
    setError('')
    startTransition(async () => {
      const result = await recordPayment(values)
      if (result?.error) {
        setError(result.error)
        return
      }
      setValues((current) => ({ ...current, amount: '', reference: '', note: '' }))
      router.refresh()
    })
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
      {error ? <div className="sm:col-span-2"><Notice>{error}</Notice></div> : null}
      {bookingId ? null : (
        <div className="sm:col-span-2">
          <SelectField
            label="Booking"
            value={values.booking_id}
            onChange={(event) => patch({ booking_id: event.target.value })}
            required
          >
            <option value="">Select a booking</option>
            {bookings.map((booking) => (
              <option key={booking.id} value={booking.id}>{booking.label}</option>
            ))}
          </SelectField>
        </div>
      )}
      <TextField
        label="Amount"
        type="number"
        min="0.01"
        step="0.01"
        inputMode="decimal"
        value={values.amount}
        onChange={(event) => patch({ amount: event.target.value })}
        required
      />
      <TextField
        label="Date received"
        type="date"
        value={values.paid_on}
        onChange={(event) => patch({ paid_on: event.target.value })}
        required
      />
      <SelectField label="Type" value={values.type} onChange={(event) => patch({ type: event.target.value })}>
        {PAYMENT_TYPES.map((type) => (
          <option key={type.value} value={type.value}>{type.label}</option>
        ))}
      </SelectField>
      <SelectField label="Mode" value={values.mode} onChange={(event) => patch({ mode: event.target.value })}>
        {PAYMENT_MODES.map((mode) => (
          <option key={mode.value} value={mode.value}>{mode.label}</option>
        ))}
      </SelectField>
      <TextField
        label="Reference note"
        value={values.reference}
        onChange={(event) => patch({ reference: event.target.value })}
        placeholder="UPI txn ID, cheque number, transfer id"
      />
      <div className="sm:col-span-2">
        <TextAreaField label="Note" value={values.note} onChange={(event) => patch({ note: event.target.value })} />
      </div>
      <div>
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Record payment'}</Button>
      </div>
    </form>
  )
}

/**
 * @param {{ paymentId: string, bookingId: string }} props
 */
export function DeletePaymentButton({ paymentId, bookingId }) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  if (!confirming) {
    return (
      <button type="button" className="text-xs text-bad" onClick={() => setConfirming(true)}>
        Delete
      </button>
    )
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        className="text-xs font-medium text-bad"
        disabled={pending}
        onClick={() => {
          setError('')
          startTransition(async () => {
            const result = await deletePayment(paymentId, bookingId)
            if (result?.error) {
              setError(result.error)
              return
            }
            setConfirming(false)
            router.refresh()
          })
        }}
      >
        {pending ? 'Deleting…' : 'Confirm delete'}
      </button>
      <button type="button" className="text-xs text-muted" onClick={() => setConfirming(false)}>
        Keep
      </button>
      {error ? <span className="text-xs text-bad">{error}</span> : null}
    </span>
  )
}
