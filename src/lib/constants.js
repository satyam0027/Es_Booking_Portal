export const SHOOT_TYPES = [
  { value: 'podcast', label: 'Podcast' },
  { value: 'solo', label: 'Solo' },
  { value: 'board', label: 'Board' },
]

export const CAMERA_SETUPS = [
  { value: '2cam', label: '2 camera' },
  { value: '3cam', label: '3 camera' },
]

export const BOOKING_STATUSES = [
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
]

export const EDITING_TYPES = [
  { value: 'none', label: 'None' },
  { value: 'podcast', label: 'Podcast editing' },
  { value: 'other', label: 'Other editing' },
]

export const PAYMENT_TYPES = [
  { value: 'advance', label: 'Advance' },
  { value: 'payment', label: 'Payment' },
  { value: 'refund', label: 'Refund' },
]

export const PAYMENT_MODES = [
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'card', label: 'Card-POS' },
  { value: 'other', label: 'Other' },
]

export const PAYMENT_STATUSES = [
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'partial', label: 'Partially paid' },
  { value: 'paid', label: 'Fully paid' },
]

export const AUDIT_LABELS = {
  'booking.created': 'Booking created',
  'booking.updated': 'Booking updated',
  'booking.cancelled': 'Booking cancelled',
  'booking.completed': 'Marked completed',
  'booking.reopened': 'Reopened',
  'payment.recorded': 'Payment recorded',
  'payment.updated': 'Payment updated',
  'payment.deleted': 'Payment deleted',
}

/**
 * @param {{ value: string, label: string }[]} options
 * @param {string | null | undefined} value
 * @returns {string}
 */
export function labelOf(options, value) {
  return options.find((option) => option.value === value)?.label || value || '—'
}
