import { useState } from 'react'
import { roleLabel, supabase, type Profile } from '../lib/supabase'

export default function ProfileView({ profile, onChange }: { profile: Profile; onChange: (p: Profile) => void }) {
  const [name, setName] = useState(profile.full_name)
  const [saved, setSaved] = useState(false)

  async function save() {
    const { data, error } = await supabase.from('profiles').update({ full_name: name.trim() })
      .eq('id', profile.id).select('id, full_name, role, instructor_id').single()
    if (!error && data) {
      onChange(data as Profile)
      setSaved(true)
    }
  }

  return (
    <div className="stack">
      <section className="card stack">
        <label className="field">
          Dein Name
          <input value={name} onChange={(e) => { setName(e.target.value); setSaved(false) }} />
        </label>
        <span className="muted">Rolle: {roleLabel[profile.role]}</span>
        <button className="primary" onClick={save} disabled={!name.trim()}>{saved ? 'Gespeichert' : 'Speichern'}</button>
      </section>
      <button className="secondary" onClick={() => supabase.auth.signOut()}>Abmelden</button>
    </div>
  )
}
