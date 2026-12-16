import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  kindLabel, niceError, supabase,
  type LessonKind, type LessonRequest, type Profile, type Slot,
} from '../lib/supabase'
import { dayKey, fmtLongDay, fmtRange, localDateTime } from '../lib/dates'
import { useLive } from '../lib/useLive'

export default function InstructorBooking({ profile }: { profile: Profile }) {
  const [slots, setSlots] = useState<Slot[]>([])
  const [requests, setRequests] = useState<LessonRequest[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)

  const load = useCallback(async () => {
    const now = new Date().toISOString()
    const [s, r, n] = await Promise.all([
      supabase.from('slots').select('*').eq('instructor_id', profile.id).gt('ends_at', now)
        .order('starts_at').limit(300),
      supabase.from('lesson_requests').select('*').eq('instructor_id', profile.id).eq('status', 'pending')
        .order('created_at'),
      supabase.rpc('student_names'),
    ])
    setSlots((s.data as Slot[]) ?? [])
    setRequests((r.data as LessonRequest[]) ?? [])
    setNames(Object.fromEntries(((n.data as { id: string; full_name: string }[]) ?? []).map((x) => [x.id, x.full_name])))
  }, [profile.id])

  useEffect(() => { load() }, [load])
  useLive(['slots', 'lesson_requests'], load)

  const byDay = useMemo(() => {
    const map = new Map<string, Slot[]>()
    for (const s of slots) {
      const k = dayKey(new Date(s.starts_at))
      map.set(k, [...(map.get(k) ?? []), s])
    }
    return [...map.entries()]
  }, [slots])

  async function run(id: string, fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(id)
    setError('')
    const { error } = await fn()
    setBusy(null)
    setConfirm(null)
    if (error) setError(niceError(error.message))
    load()
  }

  return (
    <div className="stack">
      {error && <p className="error card" role="alert">{error}</p>}

      <section className="stack-s">
        <h2>Offene Anfragen {requests.length > 0 && <span className="pill">{requests.length}</span>}</h2>
        {requests.length === 0 && <p className="muted">Keine offenen Anfragen.</p>}
        {requests.map((r) => (
          <RequestCard key={r.id} request={r} name={names[r.student_id] ?? 'Fahrschüler'}
            busy={busy === r.id}
            onAnswer={(accept, startsAt, mins, answer) => run(r.id, () => supabase.rpc('answer_request', {
              p_request: r.id, p_accept: accept, p_starts_at: startsAt, p_minutes: mins, p_answer: answer,
            }))} />
        ))}
      </section>

      <section className="stack-s">
        <h2>Freie Termine anlegen</h2>
        <NewSlotsForm profile={profile} onDone={load} onError={setError} />
      </section>

      <section className="stack-s">
        <h2>Kommende Termine</h2>
        {byDay.length === 0 && <p className="muted">Noch keine Termine angelegt.</p>}
        {byDay.map(([k, list]) => (
          <div key={k} className="card list">
            <strong className="pad-x">{fmtLongDay(list[0].starts_at)}</strong>
            {list.map((s) => (
              <div key={s.id} className="row line">
                <div className="list-text">
                  <strong>{fmtRange(s.starts_at, s.ends_at)}</strong>
                  <span className="muted">
                    {kindLabel[s.kind]} · {s.student_id ? names[s.student_id] ?? 'gebucht' : 'frei'}
                  </span>
                </div>
                {s.student_id ? (
                  confirm === s.id ? (
                    <button className="small danger" disabled={busy === s.id}
                      onClick={() => run(s.id, () => supabase.rpc('staff_cancel_slot', { p_slot: s.id }))}>
                      Wirklich absagen?
                    </button>
                  ) : (
                    <button className="small secondary" onClick={() => setConfirm(s.id)}>Absagen</button>
                  )
                ) : (
                  <button className="small secondary" disabled={busy === s.id}
                    onClick={() => run(s.id, () => supabase.from('slots').delete().eq('id', s.id))}>
                    Löschen
                  </button>
                )}
              </div>
            ))}
          </div>
        ))}
      </section>
    </div>
  )
}

function RequestCard({ request, name, busy, onAnswer }: {
  request: LessonRequest; name: string; busy: boolean
  onAnswer: (accept: boolean, startsAt: string | null, mins: number, answer: string) => void
}) {
  const [mode, setMode] = useState<'idle' | 'accept' | 'decline'>('idle')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [mins, setMins] = useState(90)
  const [answer, setAnswer] = useState('')

  return (
    <div className="card stack-s">
      <div className="list-text">
        <strong>{name}</strong>
        <span>{kindLabel[request.kind]} · Wunsch: {request.wish}</span>
        {request.note && <span className="muted">„{request.note}“</span>}
      </div>

      {mode === 'idle' && (
        <div className="row gap">
          <button className="secondary grow" onClick={() => setMode('decline')}>Ablehnen</button>
          <button className="primary grow" onClick={() => setMode('accept')}>Termin geben</button>
        </div>
      )}

      {mode === 'accept' && (
        <form className="stack-s" onSubmit={(e) => {
          e.preventDefault()
          onAnswer(true, localDateTime(date, time).toISOString(), mins, answer.trim())
        }}>
          <div className="row gap">
            <label className="field grow">Datum<input type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></label>
            <label className="field grow">Uhrzeit<input type="time" required value={time} onChange={(e) => setTime(e.target.value)} /></label>
          </div>
          <DurationSelect value={mins} onChange={setMins} />
          <label className="field">Hinweis (optional)<input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="z. B. Treffpunkt Fahrschule" /></label>
          <div className="row gap">
            <button type="button" className="secondary grow" onClick={() => setMode('idle')}>Zurück</button>
            <button className="primary grow" disabled={busy}>Bestätigen</button>
          </div>
        </form>
      )}

      {mode === 'decline' && (
        <form className="stack-s" onSubmit={(e) => { e.preventDefault(); onAnswer(false, null, 90, answer.trim()) }}>
          <label className="field">Kurze Begründung oder Gegenvorschlag
            <input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="z. B. Samstag geht nicht, aber Freitag 16 Uhr" />
          </label>
          <div className="row gap">
            <button type="button" className="secondary grow" onClick={() => setMode('idle')}>Zurück</button>
            <button className="danger grow" disabled={busy}>Ablehnen</button>
          </div>
        </form>
      )}
    </div>
  )
}

function DurationSelect({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <label className="field">
      Dauer
      <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        <option value={45}>45 Minuten</option>
        <option value={90}>90 Minuten (Doppelstunde)</option>
        <option value={135}>135 Minuten (3 × 45)</option>
      </select>
    </label>
  )
}

function NewSlotsForm({ profile, onDone, onError }: { profile: Profile; onDone: () => void; onError: (m: string) => void }) {
  const [date, setDate] = useState(dayKey(new Date(Date.now() + 86400000)))
  const [times, setTimes] = useState('08:00, 09:30, 11:00')
  const [mins, setMins] = useState(90)
  const [kind, setKind] = useState<LessonKind>('uebung')
  const [weeks, setWeeks] = useState(1)
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    const list = times.split(/[,;\s]+/).filter((t) => /^\d{1,2}:\d{2}$/.test(t))
    if (list.length === 0) { onError('Bitte Uhrzeiten wie 08:00, 09:30 eingeben.'); return }
    const rows = []
    for (let w = 0; w < weeks; w++) {
      for (const t of list) {
        const start = localDateTime(date, t)
        start.setDate(start.getDate() + 7 * w)
        if (+start <= Date.now()) continue
        rows.push({
          instructor_id: profile.id, kind,
          starts_at: start.toISOString(),
          ends_at: new Date(+start + mins * 60000).toISOString(),
        })
      }
    }
    setSaving(true)
    setDone('')
    const { error } = await supabase.from('slots').insert(rows)
    setSaving(false)
    if (error) onError(niceError(error.message) + ' Es wurde nichts angelegt.')
    else { setDone(`${rows.length} Termine angelegt.`); onDone() }
  }

  return (
    <form className="card stack-s" onSubmit={submit}>
      <label className="field">Erster Tag<input type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <label className="field">Uhrzeiten (mit Komma getrennt)<input required value={times} onChange={(e) => setTimes(e.target.value)} /></label>
      <div className="row gap">
        <div className="grow"><DurationSelect value={mins} onChange={setMins} /></div>
        <label className="field grow">Art
          <select value={kind} onChange={(e) => setKind(e.target.value as LessonKind)}>
            {Object.entries(kindLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </div>
      <label className="field">Wiederholen
        <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
          <option value={1}>Nur diesen Tag</option>
          {[2, 3, 4, 6, 8].map((n) => <option key={n} value={n}>{n} Wochen lang, gleicher Wochentag</option>)}
        </select>
      </label>
      <button className="accent" disabled={saving}>{saving ? 'Wird angelegt…' : 'Termine freigeben'}</button>
      {done && <p className="ok">{done}</p>}
    </form>
  )
}
