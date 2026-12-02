'use client'

import { useEffect, useState } from 'react'

/**
 * FullCalendar reads the clock while it paints, so it mounts after hydration.
 * @param {object} props
 * @param {object} props.settings
 * @param {object[]} props.initialEvents
 */
export function CalendarView(props) {
  const [Calendar, setCalendar] = useState(null)
  const [narrow, setNarrow] = useState(null)

  useEffect(() => {
    const media = window.matchMedia('(max-width: 1023px)')
    const apply = () => setNarrow(media.matches)
    apply()
    media.addEventListener('change', apply)
    let active = true
    import('@/components/StudioCalendar').then((module) => {
      if (active) setCalendar(() => module.StudioCalendar)
    })
    return () => {
      active = false
      media.removeEventListener('change', apply)
    }
  }, [])

  if (!Calendar || narrow === null) return <p className="text-sm text-muted">Loading calendar…</p>
  return <Calendar {...props} narrow={narrow} />
}
