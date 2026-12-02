'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import dayGridPlugin from '@fullcalendar/daygrid'
import interactionPlugin from '@fullcalendar/interaction'
import FullCalendar from '@fullcalendar/react'
import timeGridPlugin from '@fullcalendar/timegrid'
import { listCalendarBookings } from '@/app/actions/bookings'
import { minutesToTime, pad, timeToMinutes } from '@/lib/format'

/**
 * @param {Date} date
 */
function localDate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * @param {Date} date
 */
function localTime(date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * Day / month / year, for example 23/11/2026.
 * FullCalendar months are zero-based.
 * @param {{ day: number, month: number, year: number }} part
 */
function dmy(part) {
  return `${pad(part.day)}/${pad(part.month + 1)}/${part.year}`
}

/**
 * @param {{ start: { day: number, month: number, year: number }, end?: { day: number, month: number, year: number } }} arg
 */
function calendarTitle(arg) {
  const start = dmy(arg.start)
  if (!arg.end) return start
  const end = dmy(arg.end)
  return start === end ? start : `${start} – ${end}`
}

/**
 * @param {{ date: { marker: Date, day: number, month: number, year: number } }} arg
 * @param {boolean} narrow
 */
function calendarDayHeader(arg, narrow) {
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(arg.date.marker)
  if (narrow) return `${weekday} ${pad(arg.date.day)}`
  return `${weekday} ${dmy(arg.date)}`
}

/**
 * Day, week, and month calendar for the one studio room.
 * @param {object} props
 * @param {object} props.settings
 * @param {object[]} props.initialEvents
 * @param {boolean} props.narrow
 */
export function StudioCalendar({ settings, initialEvents, narrow }) {
  const router = useRouter()
  const calendarRef = useRef(null)
  const narrowRef = useRef(narrow)
  const [events, setEvents] = useState(initialEvents)
  const loadedRange = useRef('')
  const dayHeader = useCallback((arg) => calendarDayHeader(arg, narrow), [narrow])

  useEffect(() => {
    const previous = narrowRef.current
    narrowRef.current = narrow
    const api = calendarRef.current?.getApi()
    if (!api || previous === narrow) return
    const type = api.view.type
    if (previous && !narrow && type === 'timeGridDay') api.changeView('timeGridWeek')
    if (!previous && narrow && type === 'timeGridWeek') api.changeView('timeGridDay')
  }, [narrow])
  const open = settings.open_time.length === 5 ? `${settings.open_time}:00` : settings.open_time
  const close = settings.close_time.length === 5 ? `${settings.close_time}:00` : settings.close_time

  async function loadRange(info) {
    const inclusiveEnd = new Date(info.end)
    inclusiveEnd.setDate(inclusiveEnd.getDate() - 1)
    const start = localDate(info.start)
    const end = localDate(inclusiveEnd)
    const key = `${start}:${end}`
    if (loadedRange.current === key) return
    loadedRange.current = key
    const result = await listCalendarBookings(start, end)
    if (result.events) setEvents(result.events)
    else loadedRange.current = ''
  }

  function openNewBooking(date, start, end) {
    const params = new URLSearchParams({ date, start, end })
    router.push(`/bookings/new?${params.toString()}`)
  }

  return (
    <div className="studio-calendar rounded-2xl border border-line bg-panel p-3 sm:p-4">
      <FullCalendar
        ref={calendarRef}
        plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
        initialView={narrow ? 'timeGridDay' : 'timeGridWeek'}
        headerToolbar={narrow ? {
          left: 'prev,next today',
          center: 'title',
          right: '',
        } : {
          left: 'prev,next today',
          center: 'title',
          right: 'timeGridDay,timeGridWeek,dayGridMonth',
        }}
        footerToolbar={narrow ? {
          center: 'timeGridDay,timeGridWeek,dayGridMonth',
        } : false}
        firstDay={1}
        buttonText={{ today: 'Today', day: 'Day', week: 'Week', month: 'Month' }}
        titleFormat={calendarTitle}
        dayHeaderFormat={dayHeader}
        dayPopoverFormat={calendarTitle}
        views={{
          dayGridMonth: {
            dayHeaderFormat: { weekday: 'short' },
          },
        }}
        allDaySlot={false}
        slotMinTime={open}
        slotMaxTime={close}
        slotDuration="01:00:00"
        snapDuration="01:00:00"
        slotLabelInterval="01:00:00"
        slotLabelFormat={{ hour: 'numeric', minute: '2-digit', hour12: true }}
        eventTimeFormat={{ hour: 'numeric', minute: '2-digit', hour12: true }}
        height="auto"
        contentHeight={narrow ? 560 : 'auto'}
        nowIndicator
        selectable
        selectMirror
        unselectAuto
        longPressDelay={250}
        selectLongPressDelay={250}
        selectOverlap={(event) => event.extendedProps.status === 'cancelled'}
        events={events}
        datesSet={loadRange}
        eventClick={(info) => {
          info.jsEvent.preventDefault()
          router.push(`/bookings/${info.event.id}`)
        }}
        select={(info) => {
          if (info.view.type === 'dayGridMonth') return
          openNewBooking(localDate(info.start), localTime(info.start), localTime(info.end))
        }}
        dateClick={(info) => {
          if (info.view.type !== 'dayGridMonth') return
          const startTime = settings.open_time.slice(0, 5)
          const endTime = minutesToTime(Math.min(
            (timeToMinutes(startTime) || 0) + 60,
            timeToMinutes(settings.close_time) || 0,
          ))
          openNewBooking(info.dateStr.slice(0, 10), startTime, endTime)
        }}
      />
    </div>
  )
}
