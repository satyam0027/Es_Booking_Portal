/**
 * @param {{ message?: string, code?: string } | null | undefined} error
 * @returns {string}
 */
export function friendlyDbError(error) {
  const message = error?.message || 'Something went wrong. Try again.'
  const code = error?.code || ''

  if (code === '23P01' || message.includes('bookings_no_overlap')) {
    return 'That time overlaps another booking. Pick a different slot, or cancel the other one first.'
  }
  if (code === '42501' || /permission|not authorized|admins only/i.test(message)) {
    return 'You do not have permission to do that.'
  }
  if (code === '23503') {
    if (/payment/i.test(message)) {
      return 'This booking is still linked to other records, so it could not be deleted.'
    }
    return 'That record is still linked to other data.'
  }
  if (code === '23505') return 'That record already exists.'
  if (/studio hours|segment|discount|cancelled|client|camera|shoot type|settings/i.test(message)) {
    return message
  }
  return message
}
