/** @returns {string} */
export function getSupabaseUrl() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!url) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL. Copy .env.example to .env.local.')
  }
  return url
}

/** The anon key and the newer publishable key are both valid browser/server public keys. */
export function getSupabasePublicKey() {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!key) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_ANON_KEY. Copy .env.example to .env.local.')
  }
  return key
}
