import Link from 'next/link'
import { labelOf, BOOKING_STATUSES } from '@/lib/constants'

/** @param {Array<string | false | null | undefined>} parts */
export function cx(...parts) {
  return parts.filter(Boolean).join(' ')
}

const fieldClass =
  'w-full min-w-0 max-w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm text-ink outline-none transition placeholder:text-muted/70 focus:border-accent'

/**
 * @param {object} props
 * @param {'primary' | 'secondary' | 'ghost' | 'danger'} [props.variant]
 */
export function Button({ variant = 'primary', className, type = 'button', ...props }) {
  const variants = {
    primary: 'bg-accent text-white hover:bg-accent-dark',
    secondary: 'border border-line bg-white text-ink hover:bg-paper',
    ghost: 'text-ink hover:bg-ink/5',
    danger: 'bg-bad text-white hover:bg-bad/90',
  }

  return (
    <button
      type={type}
      className={cx(
        'inline-flex items-center justify-center rounded-xl px-3.5 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60',
        variants[variant],
        className,
      )}
      {...props}
    />
  )
}

/**
 * @param {object} props
 * @param {string} props.href
 */
export function ButtonLink({ href, variant = 'primary', className, children }) {
  const variants = {
    primary: 'bg-accent text-white hover:bg-accent-dark',
    secondary: 'border border-line bg-white text-ink hover:bg-paper',
    ghost: 'text-ink hover:bg-ink/5',
  }

  return (
    <Link
      href={href}
      className={cx(
        'inline-flex items-center justify-center rounded-xl px-3.5 py-2.5 text-sm font-medium transition',
        variants[variant],
        className,
      )}
    >
      {children}
    </Link>
  )
}

export function TextField({ label, hint, id, ...props }) {
  const inputId = id || props.name
  return (
    <label className="block" htmlFor={inputId}>
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      <input id={inputId} className={fieldClass} {...props} />
      {hint ? <span className="mt-1.5 block text-xs leading-5 text-muted">{hint}</span> : null}
    </label>
  )
}

export function SelectField({ label, hint, id, children, ...props }) {
  const inputId = id || props.name
  return (
    <label className="block" htmlFor={inputId}>
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      <select id={inputId} className={fieldClass} {...props}>
        {children}
      </select>
      {hint ? <span className="mt-1.5 block text-xs leading-5 text-muted">{hint}</span> : null}
    </label>
  )
}

export function TextAreaField({ label, hint, id, ...props }) {
  const inputId = id || props.name
  return (
    <label className="block" htmlFor={inputId}>
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      <textarea id={inputId} className={cx(fieldClass, 'min-h-24 resize-y')} {...props} />
      {hint ? <span className="mt-1.5 block text-xs leading-5 text-muted">{hint}</span> : null}
    </label>
  )
}

export function PageHeader({ title, description, action }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-2xl leading-tight tracking-tight break-words sm:text-3xl">{title}</h1>
        {description ? <p className="mt-1.5 max-w-2xl text-sm leading-6 break-words text-muted">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  )
}

export function Panel({ className, children }) {
  return <section className={cx('min-w-0 rounded-2xl border border-line bg-panel p-4 sm:p-5', className)}>{children}</section>
}

/** @param {{ tone?: 'error' | 'success' | 'info', children: import('react').ReactNode }} props */
export function Notice({ tone = 'error', children }) {
  const tones = {
    error: 'border-bad/20 bg-red-50 text-bad',
    success: 'border-good/20 bg-emerald-50 text-good',
    info: 'border-line bg-white text-muted',
  }
  return <div className={cx('rounded-xl border px-3 py-2 text-sm leading-6', tones[tone])}>{children}</div>
}

/** @param {{ status: string }} props */
export function StatusBadge({ status }) {
  const tones = {
    confirmed: 'bg-amber-100 text-warn',
    completed: 'bg-emerald-100 text-good',
    cancelled: 'bg-stone-200 text-stone-600',
  }
  return (
    <span className={cx('inline-flex rounded-full px-2.5 py-1 text-xs font-medium', tones[status] || 'bg-ink/5 text-muted')}>
      {labelOf(BOOKING_STATUSES, status)}
    </span>
  )
}

/** @param {{ status: string }} props */
export function PaymentBadge({ status }) {
  const tones = {
    unpaid: 'bg-amber-100 text-warn',
    partial: 'bg-orange-100 text-warn',
    paid: 'bg-emerald-100 text-good',
  }
  const labels = { unpaid: 'Unpaid', partial: 'Partially paid', paid: 'Fully paid' }
  return (
    <span className={cx('inline-flex rounded-full px-2.5 py-1 text-xs font-medium', tones[status] || 'bg-ink/5 text-muted')}>
      {labels[status] || status}
    </span>
  )
}

/**
 * @param {object} props
 * @param {string} props.title
 * @param {() => void} props.onClose
 * @param {import('react').ReactNode} props.children
 */
export function Dialog({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center sm:p-4" role="presentation">
      <button type="button" className="absolute inset-0 cursor-default" aria-label="Close" onClick={onClose} />
      <div role="dialog" aria-modal="true" className="relative max-h-[min(92dvh,40rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-line bg-panel p-4 shadow-xl sm:p-5">
        <h2 className="font-display text-2xl">{title}</h2>
        <div className="mt-3">{children}</div>
      </div>
    </div>
  )
}

export function EmptyState({ title, children }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-4 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children ? <div className="mt-1 text-sm text-muted">{children}</div> : null}
    </div>
  )
}
