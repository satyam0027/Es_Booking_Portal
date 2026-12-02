import { ButtonLink } from '@/components/ui'

export default function NotFound() {
  return (
    <div className="max-w-lg">
      <h1 className="font-display text-3xl">That page is not in the portal</h1>
      <p className="mt-2 text-sm text-muted">The link may be old, or the record was removed.</p>
      <div className="mt-5">
        <ButtonLink href="/calendar" variant="secondary">Back to the calendar</ButtonLink>
      </div>
    </div>
  )
}
