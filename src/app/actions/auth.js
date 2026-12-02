'use server'

import { redirect } from 'next/navigation'
import { limitLogin } from '@/lib/rate-limit'
import { parseLogin } from '@/lib/schemas'
import { createClient } from '@/lib/supabase/server'

/**
 * @param {{ error?: string } | null} _prev
 * @param {FormData} formData
 */
export async function login(_prev, formData) {
  const parsed = parseLogin(formData)
  if (!parsed.ok) return { error: parsed.error }
  const limited = await limitLogin(parsed.data.email)
  if (limited) return limited

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  })

  if (error) {
    return { error: 'Email or password is incorrect.' }
  }

  redirect('/calendar')
}

export async function logout() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (user) await supabase.auth.signOut()
  redirect('/login')
}
