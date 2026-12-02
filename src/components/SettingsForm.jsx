'use client'

import { useActionState } from 'react'
import { updateSettings } from '@/app/actions/settings'
import { Button, Notice, TextField } from '@/components/ui'

/** @param {{ settings: object }} props */
export function SettingsForm({ settings }) {
  const [state, action, pending] = useActionState(updateSettings, null)

  return (
    <form action={action} className="grid max-w-xl gap-4 sm:grid-cols-2">
      {state?.error ? <div className="sm:col-span-2"><Notice>{state.error}</Notice></div> : null}
      {state?.ok ? <div className="sm:col-span-2"><Notice tone="success">Settings saved. New bookings use these rates.</Notice></div> : null}
      <TextField label="Opens" name="open_time" type="time" step={60} defaultValue={settings.open_time} required />
      <TextField label="Closes" name="close_time" type="time" step={60} defaultValue={settings.close_time} required />
      <TextField label="2-camera rate / hour" name="default_rate" type="number" min="0" step="0.01" defaultValue={settings.default_rate} required />
      <TextField label="3-camera rate / hour" name="rate_3cam" type="number" min="0" step="0.01" defaultValue={settings.rate_3cam} required />
      <TextField label="Podcast editing price" name="podcast_editing_price" type="number" min="0" step="0.01" defaultValue={settings.podcast_editing_price} required />
      <TextField label="GST percent" name="gst_percent" type="number" min="0" max="100" step="0.01" defaultValue={settings.gst_percent} required />
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save settings'}</Button>
      </div>
    </form>
  )
}
