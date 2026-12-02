import { formatMoney } from '@/lib/format'

/**
 * @param {object} props
 * @param {object} props.priced
 * @param {'fixed' | 'manual'} props.priceMode
 * @param {boolean} props.gstApplied
 */
export function PriceSummary({ priced, priceMode, gstApplied }) {
  /** @type {Array<[string, number, boolean?]>} */
  const rows = []

  if (priceMode === 'manual') {
    rows.push(['Base', priced.base ?? priced.manualAmount])
    rows.push(['Segments at their rates', priced.segmentSum, true])
  } else {
    rows.push(['Base', priced.base ?? priced.segmentSum])
  }
  if (priced.editing) rows.push(['Editing', priced.editing])
  if (priced.late) rows.push(['Late night', priced.late])
  if (priced.discount) rows.push(['Discount', -Math.abs(priced.discount)])

  return (
    <div>
      <dl className="space-y-2 text-sm">
        {rows.map(([label, amount, muted]) => (
          <div key={label} className="flex items-baseline justify-between gap-4">
            <dt className={muted ? 'text-muted' : 'text-ink'}>{label}</dt>
            <dd className={muted ? 'text-muted' : 'font-medium tabular-nums'}>{formatMoney(amount)}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
        <div className="flex items-baseline justify-between gap-4">
          <span>Subtotal</span>
          <span className="tabular-nums">{formatMoney(priced.subtotal)}</span>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <span>{gstApplied ? `GST ${Number(priced.gstPercent)}%` : 'GST'}</span>
          <span className="tabular-nums">{gstApplied ? formatMoney(priced.gstAmount) : 'Not applied'}</span>
        </div>
        <div className="flex items-baseline justify-between gap-4 pt-1 text-base">
          <span className="font-medium">Total</span>
          <span className="font-display text-2xl tabular-nums">{formatMoney(priced.total)}</span>
        </div>
        {priced.advance != null ? (
          <>
            <div className="flex items-baseline justify-between gap-4">
              <span>Advance</span>
              <span className="tabular-nums">{formatMoney(priced.advance)}</span>
            </div>
            <div className="flex items-baseline justify-between gap-4 font-medium">
              <span>Balance due</span>
              <span className="tabular-nums">{formatMoney(priced.balanceDue)}</span>
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}
