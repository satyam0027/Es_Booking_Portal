'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { cancelBooking, deleteBooking, setBookingStatus } from '@/app/actions/bookings'
import { Button, Dialog, Notice, TextAreaField, TextField } from '@/components/ui'

/**
 * @param {object} props
 * @param {string} props.id
 * @param {string} props.status
 * @param {boolean} props.isAdmin
 * @param {number} props.advanceHeld
 */
export function BookingActions({ id, status, isAdmin, advanceHeld = 0 }) {
  const router = useRouter()
  const [reason, setReason] = useState('')
  const [handling, setHandling] = useState('kept')
  const [refundAmount, setRefundAmount] = useState(advanceHeld > 0 ? String(advanceHeld) : '')
  const [cancelling, setCancelling] = useState(false)
  const [confirmComplete, setConfirmComplete] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  function run(task) {
    setError('')
    startTransition(async () => {
      const result = await task()
      if (result?.error) {
        setError(result.error)
        return
      }
      if (result?.deleted) {
        router.push('/bookings')
        return
      }
      setCancelling(false)
      setConfirmComplete(false)
      setConfirmDelete(false)
      setReason('')
      router.refresh()
    })
  }

  return (
    <div className="space-y-3">
      {error ? <Notice>{error}</Notice> : null}
      <div className="flex flex-wrap gap-2">
        {status === 'confirmed' ? (
          <Button type="button" variant="secondary" disabled={pending} onClick={() => setConfirmComplete(true)}>
            Mark completed
          </Button>
        ) : null}
        {status === 'completed' ? (
          <Button type="button" variant="secondary" disabled={pending} onClick={() => run(() => setBookingStatus(id, 'confirmed'))}>
            Mark confirmed
          </Button>
        ) : null}
        {status === 'cancelled' && isAdmin ? (
          <Button type="button" variant="secondary" disabled={pending} onClick={() => run(() => setBookingStatus(id, 'confirmed'))}>
            Reopen booking
          </Button>
        ) : null}
        {status !== 'cancelled' ? (
          <Button type="button" variant="ghost" disabled={pending} onClick={() => setCancelling(true)}>
            Cancel booking
          </Button>
        ) : null}
        {isAdmin ? (
          <Button type="button" variant="danger" disabled={pending} onClick={() => setConfirmDelete(true)}>
            Delete booking
          </Button>
        ) : null}
      </div>

      {confirmComplete ? (
        <Dialog title="Mark this booking completed?" onClose={() => setConfirmComplete(false)}>
          <p className="text-sm leading-6 text-muted">The room is already finished. You can mark it confirmed again later.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" disabled={pending} onClick={() => run(() => setBookingStatus(id, 'completed'))}>
              {pending ? 'Saving…' : 'Mark completed'}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setConfirmComplete(false)}>Keep it confirmed</Button>
          </div>
        </Dialog>
      ) : null}

      {confirmDelete ? (
        <Dialog title="Delete this booking?" onClose={() => !pending && setConfirmDelete(false)}>
          <p className="text-sm leading-6 text-muted">
            This removes the booking, its hours, and any payments recorded on it. The time slot is free again. This cannot be undone.
          </p>
          <p className="mt-2 text-sm leading-6 text-muted">Cancel the booking instead if you want to keep the record.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" variant="danger" disabled={pending} onClick={() => run(() => deleteBooking(id))}>
              {pending ? 'Deleting…' : 'Delete booking'}
            </Button>
            <Button type="button" variant="secondary" disabled={pending} onClick={() => setConfirmDelete(false)}>Keep it</Button>
          </div>
        </Dialog>
      ) : null}

      {cancelling ? (
        <Dialog title="Cancel booking" onClose={() => !pending && setCancelling(false)}>
          <div className="space-y-3">
            <TextAreaField
              label="Reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="What did the client ask for?"
              required
            />
            {advanceHeld > 0 ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">Advance handling</p>
                <p className="text-xs leading-5 text-muted">Decide this with the client. A refund can be the full advance or only part of it.</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant={handling === 'kept' ? 'primary' : 'secondary'} onClick={() => setHandling('kept')}>Kept</Button>
                  <Button type="button" variant={handling === 'refunded' ? 'primary' : 'secondary'} onClick={() => setHandling('refunded')}>Refunded</Button>
                </div>
                {handling === 'refunded' ? (
                  <TextField
                    label="Refund amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    max={advanceHeld}
                    value={refundAmount}
                    onChange={(event) => setRefundAmount(event.target.value)}
                    hint={`Up to ${advanceHeld} still held as advance.`}
                  />
                ) : null}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="danger"
                disabled={pending}
                onClick={() => run(() => cancelBooking(id, {
                  reason,
                  advance: advanceHeld > 0 ? handling : 'kept',
                  refundAmount,
                }))}
              >
                {pending ? 'Cancelling…' : 'Confirm cancellation'}
              </Button>
              <Button type="button" variant="secondary" disabled={pending} onClick={() => setCancelling(false)}>Back</Button>
            </div>
          </div>
        </Dialog>
      ) : null}
    </div>
  )
}
