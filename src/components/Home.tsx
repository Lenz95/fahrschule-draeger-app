import { roleLabel, type Profile } from '../lib/supabase'

export default function Home({ profile, onOpenChat }: { profile: Profile; onOpenChat: () => void }) {
  return (
    <div className="stack">
      <section className="card">
        <span className="label">Angemeldet als</span>
        <strong className="big">{profile.full_name}</strong>
        <span className="muted">{roleLabel[profile.role]}</span>
      </section>
      <section className="card">
        <span className="label">Nächste Fahrstunde</span>
        <p className="muted">Die Terminbuchung kommt mit Version 0.2.</p>
      </section>
      <button className="accent" onClick={onOpenChat}>Nachrichten öffnen</button>
    </div>
  )
}
