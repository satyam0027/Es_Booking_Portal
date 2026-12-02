'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { saveBooking } from '@/app/actions/bookings'
import { saveClient } from '@/app/actions/clients'
import { PriceSummary } from '@/components/PriceSummary'
import { Button, Notice, Panel, SelectField, TextAreaField, TextField } from '@/components/ui'
import { CAMERA_SETUPS, EDITING_TYPES, PAYMENT_MODES, SHOOT_TYPES } from '@/lib/constants'
import { clock, formatHours, formatTime, minutesToTime, timeToMinutes } from '@/lib/format'
import { bookingError, defaultHourlyRate, priceBooking } from '@/lib/pricing'

const emptyClient = { name: '', phone: '', email: '', company: '', gstin: '' }

/**
 * @param {string | null | undefined} value
 * @param {string} fallback
 * @param {object} settings
 */
function validHour(value, fallback, settings) {
  const minutes = timeToMinutes(value)
  const open = timeToMinutes(settings.open_time)
  const close = timeToMinutes(settings.close_time)
  if (minutes == null || minutes % 60 !== 0 || minutes < open || minutes > close) return clock(fallback)
  return clock(value)
}

/**
 * @param {string} start
 * @param {string} end
 * @param {object | null} source
 * @param {object} settings
 */
/**
 * A client's special rate wins over the studio card when the segment has not been typed by hand.
 * @param {object} segment
 * @param {object} settings
 * @param {object | null | undefined} client
 */
function rateForSegment(segment, settings, client) {
  const threeCam = segment.shoot_type === 'podcast' && segment.camera_setup === '3cam'
  if (threeCam && client?.rate_3cam != null && client.rate_3cam !== '') return Number(client.rate_3cam)
  if (!threeCam && client?.rate_2cam != null && client.rate_2cam !== '') return Number(client.rate_2cam)
  return defaultHourlyRate(segment.shoot_type, segment.camera_setup, settings)
}

function makeSegment(start, end, source, settings) {
  const shoot = source?.shoot_type || 'podcast'
  const camera = shoot === 'podcast' ? (source?.camera_setup === '3cam' ? '3cam' : '2cam') : ''
  const typed = source && source.rate_per_hour !== '' && source.rate_per_hour != null
  return {
    start_time: start,
    end_time: end,
    shoot_type: shoot,
    camera_setup: camera,
    rate_per_hour: typed ? source.rate_per_hour : defaultHourlyRate(shoot, camera, settings),
    rateTouched: Boolean(source?.rateTouched),
  }
}

/**
 * @param {object[]} segments
 * @param {string} start
 * @param {string} end
 */
function coversExactly(segments, start, end) {
  if (!segments.length) return false
  if (segments[0].start_time !== start || segments[segments.length - 1].end_time !== end) return false
  for (let index = 1; index < segments.length; index += 1) {
    if (segments[index].start_time !== segments[index - 1].end_time) return false
  }
  return true
}

/**
 * Stretch or trim the partition so it still runs from start to end without a gap.
 * @param {object[]} segments
 * @param {string} start
 * @param {string} end
 * @param {object} settings
 */
function resizeSegments(segments, start, end, settings) {
  const startMin = timeToMinutes(start)
  const endMin = timeToMinutes(end)
  const seed = segments[0]
  if (startMin == null || endMin == null || endMin <= startMin) {
    return [makeSegment(start, end, seed, settings)]
  }

  let next = segments.map((segment) => ({ ...segment }))
  if (timeToMinutes(next[0].start_time) > startMin) next[0].start_time = start
  if (timeToMinutes(next[next.length - 1].end_time) < endMin) next[next.length - 1].end_time = end

  next = next
    .map((segment) => {
      const segmentStart = timeToMinutes(segment.start_time)
      const segmentEnd = timeToMinutes(segment.end_time)
      const clippedStart = Math.max(segmentStart, startMin)
      const clippedEnd = Math.min(segmentEnd, endMin)
      if (clippedEnd <= clippedStart) return null
      return {
        ...segment,
        start_time: minutesToTime(clippedStart),
        end_time: minutesToTime(clippedEnd),
      }
    })
    .filter(Boolean)

  if (!next.length || !coversExactly(next, start, end)) return [makeSegment(start, end, seed, settings)]
  return next
}

/** @param {object[]} segments */
function splitHourly(segments) {
  const result = []
  for (const segment of segments) {
    let cursor = timeToMinutes(segment.start_time)
    const end = timeToMinutes(segment.end_time)
    while (cursor < end) {
      const next = Math.min(cursor + 60, end)
      result.push({
        ...segment,
        start_time: minutesToTime(cursor),
        end_time: minutesToTime(next),
      })
      cursor = next
    }
  }
  return result
}

/** Peel one hour from the last block that is at least two hours. */
function addSegment(segments) {
  const reverseIndex = [...segments].reverse().findIndex((segment) => (
    timeToMinutes(segment.end_time) - timeToMinutes(segment.start_time) >= 120
  ))
  if (reverseIndex === -1) return segments
  const index = segments.length - 1 - reverseIndex
  const source = segments[index]
  const end = timeToMinutes(source.end_time)
  const splitAt = minutesToTime(end - 60)
  const next = segments.slice()
  next[index] = { ...source, end_time: splitAt }
  next.splice(index + 1, 0, { ...source, start_time: splitAt, end_time: source.end_time })
  return next
}

/**
 * @param {object[]} segments
 * @param {number} index
 */
function removeSegment(segments, index) {
  if (segments.length < 2) return segments
  const next = segments.slice()
  if (index === 0) {
    next[1] = { ...next[1], start_time: next[0].start_time }
    next.shift()
  } else {
    next[index - 1] = { ...next[index - 1], end_time: next[index].end_time }
    next.splice(index, 1)
  }
  return next
}

/**
 * @param {string} open
 * @param {string} close
 * @param {boolean} includeClose
 */
function hourChoices(open, close, includeClose) {
  const start = timeToMinutes(open)
  const end = timeToMinutes(close)
  const options = []
  for (let cursor = start; cursor < end; cursor += 60) options.push(minutesToTime(cursor))
  if (includeClose) options.push(minutesToTime(end))
  return options
}

/**
 * @param {object} props
 */
function buildInitial({ settings, date, start, end, initial }) {
  if (initial) {
    const segments = (initial.segments || []).map((segment) => ({
      ...segment,
      camera_setup: segment.shoot_type === 'podcast' ? (segment.camera_setup || '2cam') : '',
      rateTouched: false,
    }))
    return {
      advance_amount: '',
      advance_mode: 'upi',
      advance_reference: '',
      ...initial,
      start_time: initial.start_time || segments[0]?.start_time,
      end_time: initial.end_time || segments[segments.length - 1]?.end_time,
      segments,
      advance_received: false,
      advance_date: initial.booking_date,
    }
  }

  let startTime = validHour(start, settings.open_time, settings)
  if (timeToMinutes(startTime) >= timeToMinutes(settings.close_time)) {
    startTime = minutesToTime(timeToMinutes(settings.close_time) - 60)
  }
  const latest = Math.min(timeToMinutes(startTime) + 60, timeToMinutes(settings.close_time))
  let endTime = validHour(end, minutesToTime(latest), settings)
  if (timeToMinutes(endTime) <= timeToMinutes(startTime) || timeToMinutes(endTime) > timeToMinutes(settings.close_time)) {
    endTime = minutesToTime(latest)
  }

  return {
    client_id: '',
    booking_date: date || '',
    start_time: startTime,
    end_time: endTime,
    price_mode: 'fixed',
    manual_amount: '',
    manual_price_note: '',
    gst_applied: true,
    gst_percent: settings.gst_percent,
    late_night_applied: false,
    late_night_charge: '',
    editing_type: 'none',
    editing_price: 0,
    discount: '',
    notes: '',
    segments: [makeSegment(startTime, endTime, null, settings)],
    advance_received: false,
    advance_amount: '',
    advance_mode: 'upi',
    advance_date: date || '',
    advance_reference: '',
  }
}

/**
 * @param {object} props
 * @param {object[]} props.clients
 * @param {string} props.clientId
 * @param {(id: string) => void} props.onSelect
 * @param {() => void} props.onAdd
 */
function ClientPicker({ clients, clientId, onSelect, onAdd }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const selected = clients.find((client) => client.id === clientId)
  const needle = query.trim().toLowerCase()
  const matches = clients.filter((client) => {
    const haystack = [client.name, client.phone, client.email, client.company, client.gstin].filter(Boolean).join(' ').toLowerCase()
    return haystack.includes(needle)
  })

  return (
    <div className="relative">
      <label className="block" htmlFor="client-search">
        <span className="mb-1.5 block text-sm font-medium">Client</span>
        <input
          id="client-search"
          value={open ? query : (selected?.name || '')}
          onChange={(event) => {
            setQuery(event.target.value)
            setOpen(true)
            if (!event.target.value) onSelect('')
          }}
          onFocus={() => {
            setQuery('')
            setOpen(true)
          }}
          onBlur={() => setOpen(false)}
          placeholder="Search by name, phone, email, or company"
          className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-accent"
          autoComplete="off"
        />
      </label>
      {open ? (
        <div className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-line bg-white shadow-lg">
          {matches.length === 0 ? <p className="px-3 py-2 text-sm text-muted">No matching clients.</p> : null}
          {matches.map((client) => (
            <button
              key={client.id}
              type="button"
              className="block w-full px-3 py-2 text-left text-sm hover:bg-paper"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onSelect(client.id)
                setQuery('')
                setOpen(false)
              }}
            >
              <span className="font-medium">{client.name}</span>
              <span className="mt-0.5 block text-xs text-muted">
                {[client.phone, client.company, client.email].filter(Boolean).join(' · ') || 'No contact details'}
              </span>
            </button>
          ))}
          <button
            type="button"
            className="block w-full border-t border-line px-3 py-2.5 text-left text-sm font-medium text-accent"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setOpen(false)
              onAdd()
            }}
          >
            Add new client
          </button>
        </div>
      ) : null}
    </div>
  )
}

/**
 * @param {object} props
 * @param {boolean} props.active
 * @param {() => void} props.onClick
 * @param {import('react').ReactNode} props.children
 */
function Choice({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={active
        ? 'rounded-xl bg-ink px-3 py-2 text-sm font-medium text-white'
        : 'rounded-xl border border-line bg-white px-3 py-2 text-sm text-ink hover:bg-paper'}
      aria-pressed={active}
    >
      {children}
    </button>
  )
}

/**
 * @param {object} props
 * @param {object[]} props.clients
 * @param {object} props.settings
 * @param {object} [props.initial]
 * @param {string} [props.date]
 * @param {string} [props.start]
 * @param {string} [props.end]
 */
export function BookingForm({ clients: initialClients, settings, initial, date, start, end }) {
  const router = useRouter()
  const [clients, setClients] = useState(initialClients)
  const [error, setError] = useState('')
  const [clientError, setClientError] = useState('')
  const [showClient, setShowClient] = useState(initialClients.length === 0)
  const [draftClient, setDraftClient] = useState(emptyClient)
  const [pending, startTransition] = useTransition()
  const [clientPending, startClientTransition] = useTransition()
  const [form, setForm] = useState(() => buildInitial({ settings, date, start, end, initial }))

  const priced = useMemo(() => priceBooking({
    ...form,
    advance: form.advance_received ? form.advance_amount : 0,
  }, settings), [form, settings])

  const startOptions = hourChoices(settings.open_time, settings.close_time, false)
  const endOptions = hourChoices(form.start_time, settings.close_time, true)
    .filter((time) => timeToMinutes(time) > timeToMinutes(form.start_time))
  const canSplit = form.segments.some((segment) => timeToMinutes(segment.end_time) - timeToMinutes(segment.start_time) > 60)
  const canAdd = form.segments.some((segment) => timeToMinutes(segment.end_time) - timeToMinutes(segment.start_time) >= 120)

  function patch(partial) {
    setForm((current) => ({ ...current, ...partial }))
  }

  function changeDate(bookingDate) {
    setForm((current) => ({
      ...current,
      booking_date: bookingDate,
      advance_date: !current.advance_date || current.advance_date === current.booking_date
        ? bookingDate
        : current.advance_date,
    }))
  }

  function changeRange(partial) {
    setForm((current) => {
      const startTime = partial.start_time || current.start_time
      let endTime = partial.end_time || current.end_time
      if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
        endTime = minutesToTime(Math.min(timeToMinutes(startTime) + 60, timeToMinutes(settings.close_time)))
      }
      return {
        ...current,
        start_time: startTime,
        end_time: endTime,
        segments: resizeSegments(current.segments, startTime, endTime, settings),
      }
    })
  }

  function updateSegment(index, partial) {
    setForm((current) => ({
      ...current,
      segments: current.segments.map((segment, segmentIndex) => {
        if (segmentIndex !== index) return segment
        const next = { ...segment, ...partial }
        if (partial.shoot_type && partial.shoot_type !== 'podcast') next.camera_setup = ''
        if (partial.shoot_type === 'podcast' && !next.camera_setup) next.camera_setup = '2cam'
        if (partial.rate_per_hour !== undefined) next.rateTouched = true
        if ((partial.shoot_type || partial.camera_setup) && !segment.rateTouched) {
          const client = clients.find((item) => item.id === current.client_id)
          next.rate_per_hour = rateForSegment(next, settings, client)
        }
        return next
      }),
    }))
  }

  function createClient() {
    setClientError('')
    startClientTransition(async () => {
      const result = await saveClient(draftClient)
      if (result.error) {
        setClientError(result.error)
        return
      }
      const client = result.client
      setClients((current) => [...current, client].sort((a, b) => a.name.localeCompare(b.name)))
      patch({ client_id: client.id })
      setDraftClient(emptyClient)
      setShowClient(false)
    })
  }

  function submit(event) {
    event.preventDefault()
    const problem = bookingError(form, settings)
    if (problem) {
      setError(problem)
      return
    }
    setError('')
    startTransition(async () => {
      const result = await saveBooking(form)
      if (result?.error) {
        setError(result.error)
        return
      }
      router.push(`/bookings/${result.id}`)
    })
  }

  return (
    <form onSubmit={submit} className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <div className="min-w-0 space-y-4">
        <Panel className="space-y-4">
          <ClientPicker
            clients={clients}
            clientId={form.client_id}
            onSelect={(clientId) => {
              const client = clients.find((item) => item.id === clientId)
              setForm((current) => ({
                ...current,
                client_id: clientId,
                segments: current.segments.map((segment) => (
                  segment.rateTouched ? segment : { ...segment, rate_per_hour: rateForSegment(segment, settings, client) }
                )),
              }))
            }}
            onAdd={() => setShowClient(true)}
          />
          <button type="button" className="text-sm font-medium text-accent" onClick={() => setShowClient((open) => !open)}>
            {showClient ? 'Hide new client' : 'Add new client'}
          </button>
          {showClient ? (
            <div className="grid gap-3 rounded-xl border border-line bg-paper/60 p-3 sm:grid-cols-2">
              <TextField label="Name" value={draftClient.name} onChange={(event) => setDraftClient((current) => ({ ...current, name: event.target.value }))} />
              <TextField label="Phone" value={draftClient.phone} onChange={(event) => setDraftClient((current) => ({ ...current, phone: event.target.value }))} />
              <TextField label="Email" type="email" value={draftClient.email} onChange={(event) => setDraftClient((current) => ({ ...current, email: event.target.value }))} />
              <TextField label="Company" value={draftClient.company} onChange={(event) => setDraftClient((current) => ({ ...current, company: event.target.value }))} />
              <div className="sm:col-span-2">
                <TextField label="GSTIN" value={draftClient.gstin} onChange={(event) => setDraftClient((current) => ({ ...current, gstin: event.target.value.toUpperCase() }))} maxLength={15} />
              </div>
              {clientError ? <div className="sm:col-span-2"><Notice>{clientError}</Notice></div> : null}
              <div className="sm:col-span-2">
                <Button type="button" onClick={createClient} disabled={clientPending}>
                  {clientPending ? 'Saving client…' : 'Save client'}
                </Button>
              </div>
            </div>
          ) : null}
        </Panel>

        <Panel>
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField label="Date" type="date" value={form.booking_date} onChange={(event) => changeDate(event.target.value)} required />
            <SelectField label="Start" value={form.start_time} onChange={(event) => changeRange({ start_time: event.target.value })}>
              {startOptions.map((time) => <option key={time} value={time}>{formatTime(time)}</option>)}
            </SelectField>
            <SelectField label="End" value={form.end_time} onChange={(event) => changeRange({ end_time: event.target.value })}>
              {endOptions.map((time) => <option key={time} value={time}>{formatTime(time)}</option>)}
            </SelectField>
          </div>
          <p className="mt-3 text-xs leading-5 text-muted">
            Hours run from {formatTime(settings.open_time)} to {formatTime(settings.close_time)}. The room is held for the whole range.
          </p>
        </Panel>

        <Panel className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-medium">Segments</h2>
              <p className="text-xs leading-5 text-muted">One segment covers the booking until you split it. Hours stay continuous.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" disabled={!canSplit} onClick={() => patch({ segments: splitHourly(form.segments) })}>
                Split into hours
              </Button>
              <Button type="button" variant="secondary" disabled={!canAdd} onClick={() => patch({ segments: addSegment(form.segments) })}>
                Add segment
              </Button>
            </div>
          </div>
          {form.segments.map((segment, index) => (
            <div key={`${segment.start_time}-${index}`} className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-2">
              <p className="text-sm font-medium sm:col-span-2">
                {formatTime(segment.start_time)}–{formatTime(segment.end_time)}
                <span className="ml-2 font-normal text-muted">{formatHours((timeToMinutes(segment.end_time) - timeToMinutes(segment.start_time)) / 60)}</span>
              </p>
              <SelectField label="Shoot" value={segment.shoot_type} onChange={(event) => updateSegment(index, { shoot_type: event.target.value })}>
                {SHOOT_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
              </SelectField>
              {segment.shoot_type === 'podcast' ? (
                <SelectField label="Cameras" value={segment.camera_setup} onChange={(event) => updateSegment(index, { camera_setup: event.target.value })}>
                  {CAMERA_SETUPS.map((setup) => <option key={setup.value} value={setup.value}>{setup.label}</option>)}
                </SelectField>
              ) : <div className="hidden sm:block" />}
              <TextField
                label="Rate per hour"
                type="number"
                min="0"
                step="0.01"
                value={segment.rate_per_hour}
                onChange={(event) => updateSegment(index, { rate_per_hour: event.target.value })}
              />
              {form.segments.length > 1 ? (
                <div className="flex items-end">
                  <Button type="button" variant="ghost" onClick={() => patch({ segments: removeSegment(form.segments, index) })}>
                    Remove
                  </Button>
                </div>
              ) : null}
            </div>
          ))}
        </Panel>

        <Panel className="space-y-4">
          <div>
            <p className="mb-2 text-sm font-medium">Editing</p>
            <div className="flex flex-wrap gap-2">
              {EDITING_TYPES.map((type) => (
                <Choice
                  key={type.value}
                  active={form.editing_type === type.value}
                  onClick={() => {
                    if (type.value === 'none') patch({ editing_type: 'none', editing_price: 0 })
                    else if (type.value === 'podcast') patch({ editing_type: 'podcast', editing_price: settings.podcast_editing_price })
                    else patch({ editing_type: 'other', editing_price: form.editing_type === 'other' ? form.editing_price : '' })
                  }}
                >
                  {type.label}
                </Choice>
              ))}
            </div>
            {form.editing_type === 'podcast' ? (
              <div className="mt-3 max-w-xs">
                <TextField
                  label="Podcast editing"
                  type="number"
                  min="0"
                  step="0.01"
                  hint="Filled at the flat podcast editing price. Change it only for this booking."
                  value={form.editing_price}
                  onChange={(event) => patch({ editing_price: event.target.value })}
                />
              </div>
            ) : null}
            {form.editing_type === 'other' ? (
              <div className="mt-3 max-w-xs">
                <TextField
                  label="Other editing price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.editing_price}
                  onChange={(event) => patch({ editing_price: event.target.value })}
                />
              </div>
            ) : null}
          </div>

          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={form.late_night_applied}
              onChange={(event) => patch({ late_night_applied: event.target.checked })}
            />
            Apply late-night charge
          </label>
          {form.late_night_applied ? (
            <div className="max-w-xs">
              <TextField
                label="Late-night amount"
                type="number"
                min="0"
                step="0.01"
                hint="This is never added on its own. Enter the amount for this booking."
                value={form.late_night_charge}
                onChange={(event) => patch({ late_night_charge: event.target.value })}
              />
            </div>
          ) : null}

          <div>
            <p className="mb-2 text-sm font-medium">GST</p>
            <div className="flex flex-wrap gap-2">
              <Choice active={form.gst_applied} onClick={() => patch({ gst_applied: true, gst_percent: settings.gst_percent })}>
                With GST ({Number(settings.gst_percent)}%)
              </Choice>
              <Choice active={!form.gst_applied} onClick={() => patch({ gst_applied: false })}>
                Without GST
              </Choice>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted">Rates are exclusive of GST. GST is added on top.</p>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">Price mode</p>
            <div className="flex flex-wrap gap-2">
              <Choice active={form.price_mode === 'fixed'} onClick={() => patch({ price_mode: 'fixed' })}>Fixed</Choice>
              <Choice active={form.price_mode === 'manual'} onClick={() => patch({ price_mode: 'manual' })}>Manual</Choice>
            </div>
            {form.price_mode === 'fixed' ? (
              <p className="mt-2 text-xs leading-5 text-muted">
                Podcast with 3 cameras starts at the 3-camera rate. Every other hour starts at the studio rate. You can still edit a segment rate.
              </p>
            ) : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <TextField
                  label="Base price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.manual_amount}
                  onChange={(event) => patch({ manual_amount: event.target.value })}
                />
                <TextField
                  label="Why this price"
                  value={form.manual_price_note}
                  onChange={(event) => patch({ manual_price_note: event.target.value })}
                  required
                />
              </div>
            )}
          </div>

          <div className="max-w-xs">
            <TextField
              label="Discount"
              type="number"
              min="0"
              step="0.01"
              value={form.discount}
              onChange={(event) => patch({ discount: event.target.value })}
            />
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">Advance received?</p>
            <div className="flex flex-wrap gap-2">
              <Choice active={!form.advance_received} onClick={() => patch({ advance_received: false })}>No</Choice>
              <Choice active={form.advance_received} onClick={() => patch({ advance_received: true })}>Yes</Choice>
            </div>
            {initial ? <p className="mt-2 text-xs leading-5 text-muted">Yes records another advance. Payments already on this booking stay where they are.</p> : null}
            {form.advance_received ? (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <TextField label="Amount" type="number" min="0" step="0.01" value={form.advance_amount} onChange={(event) => patch({ advance_amount: event.target.value })} />
                <SelectField label="Mode" value={form.advance_mode} onChange={(event) => patch({ advance_mode: event.target.value })}>
                  {PAYMENT_MODES.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}
                </SelectField>
                <TextField label="Date" type="date" value={form.advance_date} onChange={(event) => patch({ advance_date: event.target.value })} />
                <TextField label="Reference" value={form.advance_reference} onChange={(event) => patch({ advance_reference: event.target.value })} />
              </div>
            ) : null}
          </div>

          <TextAreaField label="Notes" value={form.notes} onChange={(event) => patch({ notes: event.target.value })} />
        </Panel>
      </div>

      <div className="min-w-0 space-y-3 lg:sticky lg:top-4">
        <Panel>
          <h2 className="mb-3 font-medium">Price summary</h2>
          <PriceSummary priced={priced} priceMode={form.price_mode} gstApplied={form.gst_applied} />
        </Panel>
        {error ? <Notice>{error}</Notice> : null}
        <Button type="submit" className="w-full" disabled={pending || clientPending}>
          {pending ? 'Saving…' : initial ? 'Save changes' : 'Create booking'}
        </Button>
      </div>
    </form>
  )
}
