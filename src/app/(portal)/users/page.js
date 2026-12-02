import { UsersManager } from '@/components/UsersManager'
import { PageHeader } from '@/components/ui'
import { requireAdmin } from '@/lib/auth'

export const metadata = { title: 'Users' }

export default async function UsersPage() {
  const { supabase, profile } = await requireAdmin()
  const { data, error } = await supabase.from('profiles').select('id, name, email, role').order('name')
  if (error) throw new Error(error.message)

  return (
    <div>
      <PageHeader
        title="Users"
        description="Admins see reports, settings, and this page. Access staff can run the studio day: bookings, clients, and payments."
      />
      <UsersManager users={data || []} currentUserId={profile.id} />
    </div>
  )
}
