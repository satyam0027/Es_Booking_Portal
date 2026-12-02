/**
 * Build a PostgREST `or` filter for case-insensitive matches.
 * @param {string[]} columns
 * @param {string} raw
 * @returns {string | null}
 */
export function orIlike(columns, raw) {
  const cleaned = String(raw || '').replace(/[%_"]/g, '').trim()
  if (!cleaned) return null
  const quoted = `"%${cleaned}%"`
  return columns.map((column) => `${column}.ilike.${quoted}`).join(',')
}
