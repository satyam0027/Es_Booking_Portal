'use client'

import { useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatMoney } from '@/lib/format'

const COLORS = ['#b4532a', '#246349', '#2563eb', '#8a5a12', '#57534e', '#1c1915']

/**
 * @param {object} props
 * @param {{ name: string, value: number }[]} props.slices
 * @param {string} props.title
 */
function useNarrow() {
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 639px)')
    const apply = () => setNarrow(media.matches)
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [])
  return narrow
}

function PieBlock({ title, slices }) {
  const data = slices.filter((slice) => slice.value > 0)
  return (
    <section className="min-w-0 rounded-2xl border border-line bg-panel p-4">
      <h2 className="mb-2 font-medium">{title}</h2>
      {data.length === 0 ? <p className="text-sm text-muted">Nothing in this range.</p> : (
        <div className="h-64 min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data} dataKey="value" nameKey="name" innerRadius={42} outerRadius={72}>
                {data.map((slice, index) => <Cell key={slice.name} fill={COLORS[index % COLORS.length]} />)}
              </Pie>
              <Tooltip formatter={(value) => formatMoney(value)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  )
}

/**
 * @param {object} props
 * @param {{ period: string, gross: number, gst: number, net: number }[]} props.periods
 * @param {{ name: string, value: number }[]} props.cameras
 * @param {{ name: string, value: number }[]} props.shoots
 * @param {{ name: string, value: number }[]} props.editing
 * @param {{ name: string, value: number }[]} props.gstSplit
 * @param {{ name: string, value: number }[]} props.modes
 * @param {{ name: string, value: number }[]} props.clients
 */
export function DashboardCharts({ periods, cameras, shoots, editing, gstSplit, modes, clients }) {
  const narrow = useNarrow()
  return (
    <div className="mt-5 grid min-w-0 gap-4 lg:grid-cols-2">
      <section className="min-w-0 rounded-2xl border border-line bg-panel p-4 lg:col-span-2">
        <h2 className="mb-2 font-medium">Revenue</h2>
        {periods.length === 0 ? <p className="text-sm text-muted">Nothing in this range.</p> : (
          <div className="h-72 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={periods} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#e4d9c8" vertical={false} />
                <XAxis
                  dataKey="period"
                  tick={{ fontSize: 11 }}
                  interval="preserveStartEnd"
                  minTickGap={8}
                  angle={narrow ? -35 : 0}
                  textAnchor={narrow ? 'end' : 'middle'}
                  height={narrow ? 56 : 30}
                />
                <YAxis tick={{ fontSize: 11 }} width={48} />
                <Tooltip formatter={(value) => formatMoney(value)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="gross" name="Gross" fill="#b4532a" radius={[4, 4, 0, 0]} />
                <Bar dataKey="gst" name="GST" fill="#8a5a12" radius={[4, 4, 0, 0]} />
                <Bar dataKey="net" name="Net" fill="#246349" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
      <PieBlock title="2 camera vs 3 camera" slices={cameras} />
      <PieBlock title="Shoot type" slices={shoots} />
      <PieBlock title="Editing vs no editing" slices={editing} />
      <PieBlock title="GST vs no GST" slices={gstSplit} />
      <PieBlock title="Revenue by payment mode" slices={modes} />
      <section className="min-w-0 rounded-2xl border border-line bg-panel p-4">
        <h2 className="mb-3 font-medium">Top clients</h2>
        {clients.length === 0 ? <p className="text-sm text-muted">Nothing in this range.</p> : (
          <ol className="space-y-2">
            {clients.map((client) => (
              <li key={client.name} className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 break-words">{client.name}</span>
                <span className="tabular-nums">{formatMoney(client.value)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}
