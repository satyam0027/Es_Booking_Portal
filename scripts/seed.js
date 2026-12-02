const fs = require('fs')
const path = require('path')
const dotenv = require('dotenv')
const { createClient } = require('@supabase/supabase-js')

const root = path.join(__dirname, '..')

for (const file of ['.env.local', '.env']) {
  const fullPath = path.join(root, file)
  if (fs.existsSync(fullPath)) {
    dotenv.config({ path: fullPath })
  }
}

const DEFAULT_SETTINGS = {
  id: 1,
  open_time: '10:00',
  close_time: '22:00',
  default_rate: 2000,
  rate_3cam: 3000,
  podcast_editing_price: 3000,
  gst_percent: 18,
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} email
 */
async function findUserByEmail(supabase, email) {
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    const found = data.users.find((user) => user.email?.toLowerCase() === email)
    if (found) return found
    if (data.users.length < 200) return null
  }
  return null
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const email = String(process.env.SEED_ADMIN_EMAIL || 'admin@espodcast.local').trim().toLowerCase()
  const password = process.env.SEED_ADMIN_PASSWORD || ''
  const name = String(process.env.SEED_ADMIN_NAME || 'Studio Admin').trim() || 'Studio Admin'

  if (!url || !serviceKey) {
    console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.')
    process.exit(1)
  }
  if (password.length < 8 || password === 'change-me-please') {
    console.error('Set SEED_ADMIN_PASSWORD in .env.local to a real password of at least 8 characters.')
    process.exit(1)
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const { data: settingsRow, error: settingsReadError } = await supabase
    .from('settings')
    .select('id')
    .eq('id', 1)
    .maybeSingle()

  if (settingsReadError) {
    console.error('Could not read settings. Apply supabase/migrations/20261123000000_init.sql first.')
    console.error(settingsReadError.message)
    process.exit(1)
  }

  if (!settingsRow) {
    const { error } = await supabase.from('settings').insert(DEFAULT_SETTINGS)
    if (error) throw error
    console.log('Inserted the default settings row.')
  } else {
    console.log('Settings row already exists. Existing rates were left as they are.')
  }

  let user = await findUserByEmail(supabase, email)
  if (!user) {
    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name },
    })
    if (error) throw error
    user = data.user
    console.log('Created admin user', email)
  } else {
    console.log('Admin user already exists', email)
  }

  const { error: profileError } = await supabase.from('profiles').upsert({
    id: user.id,
    name,
    email,
    role: 'admin',
  })

  if (profileError) throw profileError
  console.log('Admin profile is ready. Sign in at /login.')
}

main().catch((error) => {
  console.error(error.message || error)
  process.exit(1)
})
