/** Formats a Date as YYYY-MM-DD using the viewer's LOCAL calendar day (not UTC). */
export function localDateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Returns the local calendar day `daysAgo` days before `from` (DST-safe, uses calendar arithmetic). */
export function localDaysAgo(daysAgo: number, from: Date = new Date()): Date {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() - daysAgo, 12, 0, 0, 0)
}
