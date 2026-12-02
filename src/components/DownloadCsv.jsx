'use client'

import { toCsv } from '@/lib/csv'

/**
 * @param {object} props
 * @param {string} props.filename
 * @param {string[]} props.headers
 * @param {unknown[][]} props.rows
 * @param {string} [props.label]
 */
export function DownloadCsv({ filename, headers, rows, label = 'Export CSV' }) {
  function download() {
    const blob = new Blob([toCsv(headers, rows)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <button type="button" onClick={download} className="rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm font-medium">
      {label}
    </button>
  )
}
