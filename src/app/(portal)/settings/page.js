import Link from 'next/link'
import { SettingsForm } from '@/components/SettingsForm'
import { PageHeader, Panel } from '@/components/ui'
import { requireAdmin } from '@/lib/auth'
import { getSettings } from '@/lib/settings'

export const metadata = { title: 'Settings' }

export default async function SettingsPage() {
  const { supabase } = await requireAdmin()
  const settings = await getSettings(supabase)

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Hours and the rate card. Changing them does not rewrite bookings that are already saved."
      />
      <SettingsForm settings={settings} />
      <Panel className="mt-5 max-w-xl">
        <h2 className="font-medium">Users</h2>
        <p className="mt-1 text-sm leading-6 text-muted">Add or remove access logins, and choose who is an admin.</p>
        <Link href="/users" className="mt-3 inline-flex rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm font-medium">Manage users</Link>
      </Panel>
    </div>
  )
}
