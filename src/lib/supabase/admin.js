import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { getSupabaseServerUrl, getSupabaseServiceKey } from '@/lib/supabase/secret'

/**
 * Service-role client. Bypasses RLS. Call it only after requireAdmin().
 * Never import this into a Client Component.
 */
export function createAdminClient() {
  return createClient(getSupabaseServerUrl(), getSupabaseServiceKey(), {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}
