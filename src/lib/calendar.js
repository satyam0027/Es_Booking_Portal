import { pad, studioToday } from '@/lib/format'

/**
 * @param {string | undefined} monthParam YYYY-MM
 */
export function resolveMonth(monthParam) {
  const match = /^(\d{4})-(\d{2})$/.exec(monthParam || '')
  const today = studioToday()
  const [todayYear, todayMonth] = today.split('-').map(Number)
  const year = match ? Number(match[1]) : todayYear
  const month = match ? Number(match[2]) : todayMonth
  const safeMonth = month >= 1 && month <= 12 ? month : todayMonth
  const safeYear = year >= 2000 && year <= 2100 ? year : todayYear
  const days = new Date(Date.UTC(safeYear, safeMonth, 0)).getUTCDate()

  return {
    year: safeYear,
    month: safeMonth,
    key: `${safeYear}-${pad(safeMonth)}`,
    start: `${safeYear}-${pad(safeMonth)}-01`,
    end: `${safeYear}-${pad(safeMonth)}-${pad(days)}`,
    today,
  }
}

/**
 * @param {number} year
 * @param {number} month
 * @param {number} delta
 * @returns {string}
 */
export function shiftMonth(year, month, delta) {
  const index = year * 12 + (month - 1) + delta
  const nextYear = Math.floor(index / 12)
  const nextMonth = (index % 12) + 1
  return `${nextYear}-${pad(nextMonth)}`
}

/**
 * Monday-first grid. Nulls are the padding days.
 * @param {number} year
 * @param {number} month
 * @returns {(string | null)[]}
 */
export function calendarCells(year, month) {
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
  const mondayOffset = (firstWeekday + 6) % 7
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
  /** @type {(string | null)[]} */
  const cells = []
  for (let index = 0; index < mondayOffset; index += 1) cells.push(null)
  for (let day = 1; day <= days; day += 1) {
    cells.push(`${year}-${pad(month)}-${pad(day)}`)
  }
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}
