'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/auth'
import { friendlyDbError } from '@/lib/errors'
import { limitWrite } from '@/lib/rate-limit'
import { parseRecordId, parseRoleChange, parseStaffUser } from '@/lib/schemas'
import { createAdminClient } from '@/lib/supabase/admin'

/** @param {object} input */
export async function createStaffUser(input) {
  const { user } = await requireAdmin()
  const limited = await limitWrite(user.id)
  if (limited) return limited
  const parsed = parseStaffUser(input)
  if (!parsed.ok) return { error: parsed.error }
  const { name, email, password, role } = parsed.data

  const admin = createAdminClient()
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name },
  })

  if (error) {
    const message = /password/i.test(error.message)
      ? 'Choose a stronger password of at least 8 characters.'
      : 'That login could not be created.'
    return { error: message }
  }

  const { error: profileError } = await admin.from('profiles').upsert({
    id: data.user.id,
    name,
    email,
    role,
  })

  if (profileError) return { error: friendlyDbError(profileError) }

  revalidatePath('/users')
  return { ok: true }
}

/**
 * @param {string} userId
 * @param {'admin' | 'access'} role
 */
export async function updateUserRole(userId, role) {
  const { supabase, profile, user } = await requireAdmin()
  const limited = await limitWrite(user.id)
  if (limited) return limited
  const parsed = parseRoleChange(userId, role)
  if (!parsed.ok) return { error: parsed.error }
  userId = parsed.data.userId
  role = parsed.data.role

  if (role !== 'admin') {
    const { data: people, error: loadError } = await supabase.from('profiles').select('id, role')
    if (loadError) return { error: friendlyDbError(loadError) }
    const target = (people || []).find((person) => person.id === userId)
    const admins = (people || []).filter((person) => person.role === 'admin')
    if (target?.role === 'admin' && admins.length <= 1) return { error: 'Keep at least one admin.' }
  }

  const admin = createAdminClient()
  const { error } = await admin.from('profiles').update({ role }).eq('id', userId)
  if (error) return { error: friendlyDbError(error) }

  revalidatePath('/users')
  if (userId === profile.id && role !== 'admin') redirect('/calendar')
  return { ok: true }
}

/** @param {string} userId */
export async function removeStaffUser(userId) {
  const { supabase, profile, user } = await requireAdmin()
  const limited = await limitWrite(user.id)
  if (limited) return limited
  const parsed = parseRecordId(userId)
  if (!parsed.ok) return { error: parsed.error }
  userId = parsed.data.id
  if (userId === profile.id) return { error: 'You cannot remove your own login.' }

  const { data: people, error } = await supabase.from('profiles').select('id, role')
  if (error) return { error: friendlyDbError(error) }
  const target = (people || []).find((person) => person.id === userId)
  if (!target) return { error: 'That user was not found.' }
  const admins = (people || []).filter((person) => person.role === 'admin')
  if (target.role === 'admin' && admins.length <= 1) return { error: 'Keep at least one admin.' }

  const admin = createAdminClient()
  const { error: deleteError } = await admin.auth.admin.deleteUser(userId)
  if (deleteError) return { error: deleteError.message }

  revalidatePath('/users')
  return { ok: true }
}
