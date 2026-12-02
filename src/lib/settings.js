import { clock } from '@/lib/format'

/**
 * @param {object} supabase
 */
export async function getSettings(supabase) {
  const { data, error } = await supabase
    .from('settings')
    .select('id, open_time, close_time, default_rate, rate_3cam, podcast_editing_price, gst_percent')
    .eq('id', 1)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) throw new Error('Studio settings are missing. Run the SQL migration.')

  return {
    id: data.id,
    open_time: clock(data.open_time),
    close_time: clock(data.close_time),
    default_rate: Number(data.default_rate),
    rate_3cam: Number(data.rate_3cam),
    podcast_editing_price: Number(data.podcast_editing_price),
    gst_percent: Number(data.gst_percent),
  }
}
