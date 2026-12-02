import { redirect } from 'next/navigation'
import { logout } from '@/app/actions/auth'
import { PortalShell } from '@/components/PortalShell'
import { Button } from '@/components/ui'
import { getSessionProfile } from '@/lib/auth'

export const dynamic = 'force-dynamic'

/** @param {{ children: import('react').ReactNode }} props */
export default async function PortalLayout({ children }) {
  const { user, profile } = await getSessionProfile()

  if (!user) redirect('/login')

  if (!profile) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6">
        <h1 className="font-display text-3xl">Account not set up</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          This login exists, but it has no studio profile. Apply the SQL migration, then run the seed script.
        </p>
        <form action={logout} className="mt-6">
          <Button type="submit" variant="secondary">Log out</Button>
        </form>
      </main>
    )
  }

  return <PortalShell profile={profile}>{children}</PortalShell>
}
