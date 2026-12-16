import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  kindLabel, niceError, statusLabel, supabase,
  type LessonKind, type LessonRequest, type Profile, type Settings, type Slot,
} from '../lib/supabase'
import { dayKey, fmtDay, fmtLongDay, fmtRange, minutes, nextDays } from '../lib/dates'
import { useLive } from '../lib/useLive'

const DAYS = 14

export default function StudentBooking({ profile }: { profile: Profile }) {
  const [slots, setSlots] = useState<Slot[]>([])
  const [requests, setRequests] = useState<LessonRequest[]>([])
  const [settings, setSettings] = useState<Settings>({ cancel_hours: 24, max_open_bookings: 3 })
  const [day, setDay] = useState(dayKey(new Date()))
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)

  const load = useCallback(async () => {
    const now = new Date().toISOString()
    const [s, r, st] = await Promise.all([
      supabase.from('slots').select('*').gt('starts_at', now).order('starts_at').limit(300),
      supabase.from('lesson_requests').select('*').eq('student_id', profile.id)
        .order('created_at', { ascending: false }).limit(10),
      supabase.from('settings').select('cancel_hours, max_open_bookings').single(),
    ])
    setSlots((s.data as Slot[]) ?? [])
    setRequests((r.data as LessonRequest[]) ?? [])
    if (st.data) setSettings(st.data as Settings)
  }, [profile.id])

  useEffect(() => { load() }, [load])
  useLive(['slots', 'lesson_requests'], load)

  const mine = slots.filter((s) => s.student_id === profile.id)
  const free = slots.filter((s) => s.student_id === null)
  const freeByDay = useMemo(() => {
    const map = new Map<string, Slot[]>()
    for (const s of free) {
      const k = dayKey(new Date(s.starts_at))
      map.set(k, [...(map.get(k) ?? []), s])
    }
    return map
  }, [free])
  const days = nextDays(DAYS)
  const dayFree = freeByDay.get(day) ?? []

  async function run(id: string, fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(id)
    setError('')
    const { error } = await fn()
    setBusy(null)
    if (error) setError(niceError(error.message))
    load()
  }

  if (!profile.instructor_id) {
    return (
      <div className="card">
        <p>Dir ist noch kein Fahrlehrer zugeordnet. Sobald die Fahrschule das erledigt hat, kannst du hier Fahrstunden buchen.</p>
      </div>
    )
  }

  const cancelDeadline = (s: Slot) => +new Date(s.starts_at) - settings.cancel_hours * 3600_000

  return (
    <div className="stack">
      {error && <p className="error card" role="alert">{error}</p>}

      <section className="stack-s">
        <h2>Meine Fahrstunden</h2>
        {mine.length === 0 && <p className="muted">Noch keine Fahrstunde gebucht.</p>}
        {mine.map((s) => {
          const canCancel = Date.now() < cancelDeadline(s)
          return (
            <div key={s.id} className="card row">
              <div className="list-text">
                <strong>{fmtLongDay(s.starts_at)}</strong>
                <span>{fmtRange(s.starts_at, s.ends_at)} · {kindLabel[s.kind]}</span>
              </div>
              {canCancel ? (
                <button className="small secondary" disabled={busy === s.id}
                  onClick={() => run(s.id, () => supabase.rpc('cancel_booking', { p_slot: s.id }))}>
                  Absagen
                </button>
              ) : (
                <span className="hint">Absage nur noch per Chat</span>
              )}
            </div>
          )
        })}
      </section>

      <section className="stack-s">
        <h2>Freie Termine</h2>
        <div className="day-strip" role="tablist" aria-label="Tag wählen">
          {days.map((d) => {
            const k = dayKey(d)
            const count = freeByDay.get(k)?.length ?? 0
            return (
              <button key={k} role="tab" aria-selected={day === k}
                className={`day ${day === k ? 'active' : ''} ${count ? '' : 'empty'}`} onClick={() => setDay(k)}>
                <span>{fmtDay(d).split(',')[0]}</span>
                <strong>{d.getDate()}.</strong>
                <span className="count">{count ? `${count} frei` : '–'}</span>
              </button>
            )
          })}
        </div>
        <div className="card list">
          {dayFree.length === 0 && <p className="muted pad">An diesem Tag ist nichts frei.</p>}
          {dayFree.map((s) => (
            <div key={s.id} className="row line">
              <div className="list-text">
                <strong>{fmtRange(s.starts_at, s.ends_at)}</strong>
                <span className="muted">{kindLabel[s.kind]} · {minutes(s.starts_at, s.ends_at)} Min.</span>
              </div>
              <button className="small primary" disabled={busy === s.id}
                onClick={() => run(s.id, () => supabase.rpc('book_slot', { p_slot: s.id }))}>
                Buchen
              </button>
            </div>
          ))}
        </div>
        <p className="hint">Absagen ist bis {settings.cancel_hours} Stunden vor Beginn möglich.</p>
      </section>

      <section className="stack-s">
        <h2>Wunschtermin anfragen</h2>
        {showForm ? (
          <RequestForm profile={profile} onDone={() => { setShowForm(false); load() }} onCancel={() => setShowForm(false)} />
        ) : (
          <button className="dashed" onClick={() => setShowForm(true)}>Keine passende Zeit? Anfrage stellen</button>
        )}
        {requests.map((r) => (
          <div key={r.id} className={`card request ${r.status}`}>
            <div className="row">
              <strong>{kindLabel[r.kind]}: {r.wish}</strong>
              <span className={`status ${r.status}`}>{statusLabel[r.status]}</span>
            </div>
            {r.answer && <span className="muted">Antwort: {r.answer}</span>}
            {r.status === 'pending' && (
              <button className="link" disabled={busy === r.id}
                onClick={() => run(r.id, () => supabase.rpc('withdraw_request', { p_request: r.id }))}>
                Anfrage zurückziehen
              </button>
            )}
          </div>
        ))}
      </section>
    </div>
  )
}

function RequestForm({ profile, onDone, onCancel }: { profile: Profile; onDone: () => void; onCancel: () => void }) {
  const [kind, setKind] = useState<LessonKind>('uebung')
  const [wish, setWish] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSending(true)
    const { error } = await supabase.from('lesson_requests').insert({
      student_id: profile.id, instructor_id: profile.instructor_id, kind, wish: wish.trim(), note: note.trim(),
    })
    setSending(false)
    if (error) setError(niceError(error.message))
    else onDone()
  }

  return (
    <form className="card stack-s" onSubmit={submit}>
      <label className="field">
        Art der Fahrt
        <select value={kind} onChange={(e) => setKind(e.target.value as LessonKind)}>
          {Object.entries(kindLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="field">
        Wann passt es dir?
        <input required maxLength={200} value={wish} onChange={(e) => setWish(e.target.value)}
          placeholder="z. B. Samstag vormittags oder Di ab 16 Uhr" />
      </label>
      <label className="field">
        Nachricht (optional)
        <textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && <p className="error">{error}</p>}
      <div className="row gap">
        <button type="button" className="secondary grow" onClick={onCancel}>Abbrechen</button>
        <button className="accent grow" disabled={sending || !wish.trim()}>Senden</button>
      </div>
    </form>
  )
}
