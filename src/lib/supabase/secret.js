import 'server-only'
import { getSupabaseUrl } from '@/lib/supabase/env'

/**
 * The service-role key bypasses RLS. It is read only in server code.
 * Never prefix it with NEXT_PUBLIC_, and never import this file from a client component.
 * @returns {string}
 */
export function getSupabaseServiceKey() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) {
    throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY.')
  }
  return key
}

/** @returns {string} */
export function getSupabaseServerUrl() {
  return getSupabaseUrl()
}
