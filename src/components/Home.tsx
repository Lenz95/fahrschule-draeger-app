import { useCallback, useEffect, useState } from 'react'
import { kindLabel, roleLabel, supabase, type Profile, type Slot } from '../lib/supabase'
import { fmtLongDay, fmtRange } from '../lib/dates'
import { useLive } from '../lib/useLive'

export default function Home({ profile, onOpenChat, onOpenTermine }: {
  profile: Profile; onOpenChat: () => void; onOpenTermine: () => void
}) {
  const [next, setNext] = useState<Slot | null | undefined>(undefined)
  const [today, setToday] = useState(0)
  const [pending, setPending] = useState(0)
  const staff = profile.role !== 'student'

  const load = useCallback(async () => {
    const now = new Date()
    const col = staff ? 'instructor_id' : 'student_id'
    let q = supabase.from('slots').select('*').eq(col, profile.id).gt('ends_at', now.toISOString())
    if (staff) q = q.not('student_id', 'is', null)
    const { data } = await q.order('starts_at').limit(20)
    const list = (data as Slot[]) ?? []
    setNext(list[0] ?? null)
    if (staff) {
      const end = new Date(now); end.setHours(23, 59, 59, 999)
      setToday(list.filter((s) => +new Date(s.starts_at) <= +end).length)
      const { count } = await supabase.from('lesson_requests').select('id', { count: 'exact', head: true })
        .eq('instructor_id', profile.id).eq('status', 'pending')
      setPending(count ?? 0)
    }
  }, [profile.id, staff])

  useEffect(() => { load() }, [load])
  useLive(['slots', 'lesson_requests'], load)

  return (
    <div className="stack">
      {staff && (
        <div className="stats">
          <div className="card"><strong className="big">{today}</strong><span className="muted">Fahrstunden heute</span></div>
          <button className="card stat-btn" onClick={onOpenTermine}><strong className="big">{pending}</strong><span className="muted">Offene Anfragen</span></button>
        </div>
      )}
      <section className="card">
        <span className="label">Nächste Fahrstunde</span>
        {next === undefined && <span className="muted">Lädt…</span>}
        {next === null && <span className="muted">{staff ? 'Keine gebuchten Fahrstunden.' : 'Noch keine Fahrstunde gebucht.'}</span>}
        {next && (
          <>
            <strong className="big">{fmtLongDay(next.starts_at)}</strong>
            <span>{fmtRange(next.starts_at, next.ends_at)} · {kindLabel[next.kind]}</span>
          </>
        )}
      </section>
      <button className="accent" onClick={onOpenTermine}>{staff ? 'Termine verwalten' : 'Fahrstunde buchen'}</button>
      <button className="secondary" onClick={onOpenChat}>Nachrichten öffnen</button>
      <p className="hint center">Angemeldet als {profile.full_name} ({roleLabel[profile.role]})</p>
    </div>
  )
}
