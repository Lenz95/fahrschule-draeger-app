const dayFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })
const longFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })
const timeFmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' })

export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const fmtDay = (iso: string | Date) => dayFmt.format(new Date(iso))
export const fmtLongDay = (iso: string | Date) => longFmt.format(new Date(iso))
export const fmtTime = (iso: string | Date) => timeFmt.format(new Date(iso))
export const fmtRange = (a: string, b: string) => `${fmtTime(a)}–${fmtTime(b)} Uhr`
export const minutes = (a: string, b: string) => Math.round((+new Date(b) - +new Date(a)) / 60000)

/** Die nächsten n Tage ab heute (lokale Zeit). */
export function nextDays(n: number): Date[] {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  return Array.from({ length: n }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
}

/** Datum (yyyy-mm-dd) und Uhrzeit (hh:mm) aus Eingabefeldern in lokale Zeit umrechnen. */
export function localDateTime(date: string, time: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  const [h, min] = time.split(':').map(Number)
  return new Date(y, m - 1, d, h, min)
}
