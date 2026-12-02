'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth'
import { friendlyDbError } from '@/lib/errors'
import { limitWrite } from '@/lib/rate-limit'
import { parseSettings } from '@/lib/schemas'

/**
 * @param {{ error?: string, ok?: boolean } | null} _prev
 * @param {FormData} formData
 */
export async function updateSettings(_prev, formData) {
  const { supabase, user } = await requireAdmin()
  const limited = await limitWrite(user.id)
  if (limited) return limited
  const parsed = parseSettings(formData)
  if (!parsed.ok) return { error: parsed.error }
  const settings = parsed.data

  const { error } = await supabase
    .from('settings')
    .update({
      open_time: settings.open_time.slice(0, 5),
      close_time: settings.close_time.slice(0, 5),
      default_rate: settings.default_rate,
      rate_3cam: settings.rate_3cam,
      podcast_editing_price: settings.podcast_editing_price,
      gst_percent: settings.gst_percent,
    })
    .eq('id', 1)

  if (error) return { error: friendlyDbError(error) }

  revalidatePath('/settings')
  revalidatePath('/bookings')
  revalidatePath('/calendar')
  return { ok: true }
}
