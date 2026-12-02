/**
 * @param {unknown} value
 */
function cell(value) {
  const text = value == null ? '' : String(value)
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

/**
 * Excel-friendly CSV, including a byte-order mark.
 * @param {string[]} headers
 * @param {unknown[][]} rows
 */
export function toCsv(headers, rows) {
  const lines = [headers, ...rows].map((row) => row.map(cell).join(','))
  return `\uFEFF${lines.join('\r\n')}`
}
