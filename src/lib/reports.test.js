import { describe, expect, it } from 'vitest'
import { paymentStatus } from './pricing.js'
import { keptAdvance, recognizedGross, sumRecognized, utilization } from './reports.js'

describe('paymentStatus', () => {
  it('marks an untouched booking unpaid, a part payment partial, and a settled booking fully paid', () => {
    expect(paymentStatus(5000, [])).toBe('unpaid')
    expect(paymentStatus(5000, [{ type: 'advance', amount: 2000 }])).toBe('partial')
    expect(paymentStatus(5000, [{ type: 'payment', amount: 5000 }])).toBe('paid')
    expect(paymentStatus(5000, [
      { type: 'payment', amount: 5000 },
      { type: 'refund', amount: 500 },
    ])).toBe('partial')
  })
})

describe('recognised revenue', () => {
  it('keeps a cancelled advance and drops the rest of that booking', () => {
    const cancelled = {
      status: 'cancelled',
      total: 9440,
      gst_amount: 1440,
      payments: [
        { type: 'advance', amount: 3000 },
        { type: 'refund', amount: 1000 },
      ],
    }
    expect(keptAdvance(cancelled)).toBe(2000)
    expect(recognizedGross(cancelled)).toBe(2000)

    const active = { status: 'confirmed', total: 4000, gst_amount: 610, payments: [] }
    expect(sumRecognized([active, cancelled])).toEqual({ gross: 6000, gst: 610, net: 5390 })
  })

  it('measures utilization against 12 hours a day', () => {
    const bookings = [{
      status: 'confirmed',
      booking_segments: [{ start_time: '10:00', end_time: '16:00' }],
    }]
    expect(utilization(bookings, 2)).toEqual({ booked: 6, available: 24, ratio: 0.25 })
  })
})