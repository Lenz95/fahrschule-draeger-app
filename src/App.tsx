import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { isConfigured, supabase, type Profile } from './lib/supabase'
import Login from './components/Login'
import Home from './components/Home'
import Chat from './components/Chat'
import ProfileView from './components/ProfileView'
import StudentBooking from './components/StudentBooking'
import InstructorBooking from './components/InstructorBooking'
import { Icon } from './components/Icon'

type Tab = 'start' | 'termine' | 'chat' | 'profil'

const tabs: { id: Tab; label: string; icon: Parameters<typeof Icon>[0]['name'] }[] = [
  { id: 'start', label: 'Start', icon: 'home' },
  { id: 'termine', label: 'Termine', icon: 'calendar' },
  { id: 'chat', label: 'Chat', icon: 'chat' },
  { id: 'profil', label: 'Profil', icon: 'user' },
]

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [tab, setTab] = useState<Tab>('start')

  useEffect(() => {
    if (!isConfigured) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) {
      setProfile(null)
      return
    }
    supabase
      .from('profiles')
      .select('id, full_name, role, instructor_id')
      .eq('id', session.user.id)
      .single()
      .then(({ data }) => setProfile(data as Profile | null))
  }, [session])

  if (!isConfigured) {
    return (
      <div className="center-screen">
        <div className="card">
          <h1>Fast fertig</h1>
          <p>Die Verbindung zu Supabase fehlt noch. Trage die Werte aus <code>.env.example</code> ein.</p>
        </div>
      </div>
    )
  }

  if (!ready) return <div className="center-screen muted">Lädt…</div>
  if (!session) return <Login />
  if (!profile) return <div className="center-screen muted">Profil wird geladen…</div>

  const titles: Record<Tab, string> = {
    start: `Hallo ${profile.full_name.split(' ')[0] || ''}`.trim(),
    termine: 'Termine',
    chat: 'Nachrichten',
    profil: 'Profil',
  }

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <span className="brand">Fahrschule Dräger</span>
          <h1>{titles[tab]}</h1>
        </div>
      </header>

      <main className="content">
        {tab === 'start' && <Home profile={profile} onOpenChat={() => setTab('chat')} onOpenTermine={() => setTab('termine')} />}
        {tab === 'termine' && (profile.role === 'student'
          ? <StudentBooking profile={profile} />
          : <InstructorBooking profile={profile} />)}
        {tab === 'chat' && <Chat profile={profile} />}
        {tab === 'profil' && <ProfileView profile={profile} onChange={setProfile} />}
      </main>

      <nav className="tabbar" aria-label="Hauptmenü">
        {tabs.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? 'active' : ''}
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => setTab(t.id)}
          >
            <Icon name={t.icon} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
