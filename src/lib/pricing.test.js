import { describe, expect, it } from 'vitest'
import { priceBooking, trustedBookingInput } from './pricing.js'

/**
 * @param {object} [overrides]
 */
function price(overrides = {}) {
  return priceBooking({
    priceMode: 'fixed',
    segments: [{ startTime: '10:00', endTime: '12:00', shootType: 'podcast', cameraSetup: '2cam' }],
    editingType: 'none',
    gstApplied: false,
    ...overrides,
  })
}

describe('priceBooking', () => {
  it('bills a 2-hour 2-camera podcast at 2000 per hour', () => {
    const priced = price()
    expect(priced.base).toBe(4000)
    expect(priced.segments[0].rate_per_hour).toBe(2000)
    expect(priced.segments[0].amount).toBe(4000)
    expect(priced.total).toBe(4000)
  })

  it('bills a 1-hour 3-camera podcast at 3000', () => {
    const priced = price({
      segments: [{ startTime: '18:00', endTime: '19:00', shootType: 'podcast', cameraSetup: '3cam' }],
    })
    expect(priced.base).toBe(3000)
    expect(priced.total).toBe(3000)
  })

  it('adds a 3-camera podcast hour to a board hour', () => {
    const priced = price({
      segments: [
        { startTime: '10:00', endTime: '11:00', shootType: 'podcast', cameraSetup: '3cam' },
        { startTime: '11:00', endTime: '12:00', shootType: 'board' },
      ],
    })
    expect(priced.segments.map((segment) => segment.amount)).toEqual([3000, 2000])
    expect(priced.segments[1].camera_setup).toBeNull()
    expect(priced.base).toBe(5000)
  })

  it('keeps a typed hourly rate instead of the rate card', () => {
    const priced = price({
      segments: [{
        startTime: '10:00',
        endTime: '12:00',
        shootType: 'podcast',
        cameraSetup: '2cam',
        ratePerHour: 2500,
      }],
    })
    expect(priced.base).toBe(5000)
  })

  it('uses the manual price as the base', () => {
    const priced = price({ priceMode: 'manual', manualAmount: 4500 })
    expect(priced.segmentSum).toBe(4000)
    expect(priced.base).toBe(4500)
    expect(priced.total).toBe(4500)
  })

  it('adds 18 percent GST on top and can leave it off', () => {
    const withGst = price({ gstApplied: true, discount: 200 })
    expect(withGst.subtotal).toBe(3800)
    expect(withGst.gstAmount).toBe(684)
    expect(withGst.total).toBe(4484)

    const withoutGst = price({ gstApplied: false, gstPercent: 18 })
    expect(withoutGst.gstAmount).toBe(0)
    expect(withoutGst.total).toBe(4000)
  })

  it('fills podcast editing at 3000 and uses a typed price for other editing', () => {
    const podcast = price({ editingType: 'podcast' })
    expect(podcast.editing).toBe(3000)
    expect(podcast.subtotal).toBe(7000)
    expect(podcast.total).toBe(7000)

    const other = price({ editingType: 'other', editingPrice: 1500 })
    expect(other.editing).toBe(1500)
    expect(other.subtotal).toBe(5500)
  })

  it('adds a late-night amount only when the charge is applied', () => {
    const on = price({ lateNightApplied: true, lateNightCharge: 500 })
    expect(on.late).toBe(500)
    expect(on.subtotal).toBe(4500)

    const off = price({ lateNightApplied: false, lateNightCharge: 500 })
    expect(off.late).toBe(0)
    expect(off.subtotal).toBe(4000)
  })

  it('subtracts a discount before GST and reports the balance after an advance', () => {
    const priced = price({
      discount: 200,
      gstApplied: true,
      advance: 1000,
    })
    expect(priced.discount).toBe(200)
    expect(priced.subtotal).toBe(3800)
    expect(priced.gstAmount).toBe(684)
    expect(priced.total).toBe(4484)
    expect(priced.advance).toBe(1000)
    expect(priced.balanceDue).toBe(3484)
  })

  it('ignores a client total and a client GST percent', () => {
    const trusted = trustedBookingInput({
      price_mode: 'fixed',
      gst_applied: true,
      gst_percent: 0,
      gstPercent: 0,
      total: 1,
      subtotal: 1,
      segments: [{
        start_time: '10:00',
        end_time: '12:00',
        shoot_type: 'podcast',
        camera_setup: '2cam',
        rate_per_hour: 2000,
        amount: 1,
      }],
    }, {
      gst_percent: 18,
      default_rate: 2000,
      rate_3cam: 3000,
      podcast_editing_price: 3000,
    })
    const priced = priceBooking(trusted, { gst_percent: 18 })
    expect(priced.gstAmount).toBe(720)
    expect(priced.total).toBe(4720)
  })
})
