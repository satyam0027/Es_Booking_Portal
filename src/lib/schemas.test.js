import { describe, expect, it } from 'vitest'
import { rateLimit } from './rate-limit.js'
import { parseBooking, parsePayment } from './schemas.js'

const settings = { open_time: '10:00', close_time: '22:00' }

describe('parseBooking', () => {
  it('accepts an hourly booking inside studio hours', () => {
    const parsed = parseBooking({
      client_id: '2b841878-14d3-4119-839d-da7ebd3f792e',
      booking_date: '2026-12-15',
      start_time: '14:00',
      end_time: '16:00',
      price_mode: 'fixed',
      gst_applied: true,
      editing_type: 'none',
      late_night_applied: false,
      discount: '',
      advance_received: false,
      advance_amount: '',
      advance_date: '',
      advance_mode: 'upi',
      advance_reference: '',
      notes: '',
      segments: [{
        start_time: '14:00',
        end_time: '16:00',
        shoot_type: 'podcast',
        camera_setup: '2cam',
        rate_per_hour: 2000,
        rateTouched: false,
      }],
    }, settings)
    expect(parsed.ok).toBe(true)
  })

  it('rejects a time outside 10:00–22:00 and a bad shoot type', () => {
    const early = parseBooking({
      client_id: '2b841878-14d3-4119-839d-da7ebd3f792e',
      booking_date: '2026-12-15',
      start_time: '08:00',
      end_time: '09:00',
      price_mode: 'fixed',
      gst_applied: false,
      editing_type: 'none',
      late_night_applied: false,
      segments: [{ start_time: '08:00', end_time: '09:00', shoot_type: 'podcast', camera_setup: '2cam', rate_per_hour: 2000 }],
    }, settings)
    expect(early.ok).toBe(false)

    const shoot = parsePayment({
      booking_id: '2b841878-14d3-4119-839d-da7ebd3f792e',
      amount: -5,
      type: 'payment',
      mode: 'upi',
      paid_on: '2026-11-23',
    })
    expect(shoot.ok).toBe(false)
  })
})

describe('rateLimit', () => {
  it('blocks the call after the limit', () => {
    const key = `test-${Date.now()}`
    expect(rateLimit(key, 2, 60_000)).toBe(true)
    expect(rateLimit(key, 2, 60_000)).toBe(true)
    expect(rateLimit(key, 2, 60_000)).toBe(false)
  })
})
