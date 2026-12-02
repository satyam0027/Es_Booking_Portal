import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

/** @returns {Promise<{ supabase: Awaited<ReturnType<typeof createClient>>, user: object | null, profile: object | null }>} */
export async function getSessionProfile() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) return { supabase, user: null, profile: null }

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, name, email, role')
    .eq('id', user.id)
    .maybeSingle()

  return { supabase, user, profile }
}

export async function requireUser() {
  const session = await getSessionProfile()
  if (!session.user) redirect('/login')
  if (!session.profile) redirect('/login?error=profile')
  return /** @type {{ supabase: typeof session.supabase, user: NonNullable<typeof session.user>, profile: NonNullable<typeof session.profile> }} */ (session)
}

export async function requireAdmin() {
  const session = await requireUser()
  if (session.profile.role !== 'admin') redirect('/calendar')
  return session
}
