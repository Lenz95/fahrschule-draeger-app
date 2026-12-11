import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

export default function Login() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setState('sending')
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      // Nur eingeladene Personen dürfen sich anmelden.
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
    })
    if (error) {
      setError('Diese E-Mail-Adresse ist nicht freigeschaltet. Bitte wende dich an die Fahrschule.')
      setState('error')
    } else {
      setState('sent')
    }
  }

  return (
    <div className="center-screen login">
      <div className="card">
        <span className="brand dark">Fahrschule Dräger</span>
        <h1>Anmelden</h1>
        {state === 'sent' ? (
          <p>Wir haben dir einen Anmelde-Link an <strong>{email}</strong> geschickt. Öffne ihn auf diesem Gerät.</p>
        ) : (
          <form onSubmit={submit} className="stack">
            <label className="field">
              E-Mail-Adresse
              <input type="email" required autoComplete="email" value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="name@beispiel.de" />
            </label>
            <button className="primary" disabled={state === 'sending'}>
              {state === 'sending' ? 'Wird gesendet…' : 'Anmelde-Link senden'}
            </button>
            {state === 'error' && <p className="error">{error}</p>}
          </form>
        )}
      </div>
    </div>
  )
}
