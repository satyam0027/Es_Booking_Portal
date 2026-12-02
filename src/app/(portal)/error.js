'use client'

import { Button } from '@/components/ui'

/** @param {{ error: Error, reset: () => void }} props */
export default function PortalError({ error, reset }) {
  return (
    <div className="max-w-lg rounded-2xl border border-line bg-panel p-6">
      <h1 className="font-display text-3xl">Something went wrong</h1>
      <p className="mt-2 text-sm leading-6 text-muted">{error.message || 'The page could not be loaded.'}</p>
      <Button type="button" className="mt-5" onClick={() => reset()}>Try again</Button>
    </div>
  )
}
