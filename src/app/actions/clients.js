'use server'

import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { friendlyDbError } from '@/lib/errors'
import { limitWrite } from '@/lib/rate-limit'
import { parseClient } from '@/lib/schemas'

/**
 * @param {unknown} value
 * @returns {number | null | false}
 */
function optionalRate(value) {
  if (value === '' || value == null) return null
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount < 0) return false
  return Math.round(amount * 100) / 100
}

/** @param {object} input */
export async function saveClient(input) {
  const { supabase, user } = await requireUser()
  const limited = await limitWrite(user.id)
  if (limited) return limited
  const parsed = parseClient(input)
  if (!parsed.ok) return { error: parsed.error }

  const name = parsed.data.name
  const email = parsed.data.email.toLowerCase()
  const gstin = parsed.data.gstin.toUpperCase()
  const rate2 = optionalRate(parsed.data.rate_2cam)
  const rate3 = optionalRate(parsed.data.rate_3cam)
  if (rate2 === false || rate3 === false) return { error: 'Special rates must be zero or more.' }

  const row = {
    name,
    phone: parsed.data.phone || null,
    email: email || null,
    company: parsed.data.company || null,
    gstin: gstin || null,
    notes: parsed.data.notes || null,
    rate_2cam: rate2,
    rate_3cam: rate3,
  }

  const clientId = parsed.data.id || null
  const clientFields = 'id, name, phone, email, company, gstin, rate_2cam, rate_3cam'
  const query = clientId
    ? supabase.from('clients').update(row).eq('id', clientId).select(clientFields).single()
    : supabase.from('clients').insert(row).select(clientFields).single()

  let { data, error } = await query
  if (error && /rate_2cam|rate_3cam/.test(error.message)) {
    const { rate_2cam: _rate2, rate_3cam: _rate3, ...plain } = row
    const retry = clientId
      ? supabase.from('clients').update(plain).eq('id', clientId).select('id, name, phone, email, company, gstin').single()
      : supabase.from('clients').insert(plain).select('id, name, phone, email, company, gstin').single()
    const retried = await retry
    if (retried.error) return { error: friendlyDbError(retried.error) }
    if (rate2 != null || rate3 != null) {
      return { error: 'The client was saved. Special rates need supabase/migrations/20261123180000_ops.sql run in the Supabase SQL editor.' }
    }
    data = retried.data
    error = null
  }
  if (error) return { error: friendlyDbError(error) }

  revalidatePath('/clients')
  revalidatePath('/bookings')
  return { ok: true, client: data }
}
