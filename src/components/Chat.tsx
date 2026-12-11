import { useEffect, useRef, useState, type FormEvent } from 'react'
import { roleLabel, supabase, type Contact, type Message, type Profile } from '../lib/supabase'
import { Icon } from './Icon'

export default function Chat({ profile }: { profile: Profile }) {
  const [contacts, setContacts] = useState<Contact[] | null>(null)
  const [active, setActive] = useState<Contact | null>(null)

  useEffect(() => {
    supabase.rpc('my_contacts').then(({ data }) => setContacts((data as Contact[]) ?? []))
  }, [])

  if (active) return <Conversation me={profile} contact={active} onBack={() => setActive(null)} />

  if (contacts === null) return <p className="muted">Lädt…</p>
  if (contacts.length === 0) {
    return (
      <div className="card">
        <p>Noch keine Kontakte. Sobald dir die Fahrschule einen Fahrlehrer zuordnet, erscheint er hier.</p>
      </div>
    )
  }

  return (
    <ul className="list card">
      {contacts.map((c) => (
        <li key={c.id}>
          <button className="list-item" onClick={() => setActive(c)}>
            <span className="avatar">{initials(c.full_name)}</span>
            <span className="list-text">
              <strong>{c.full_name}</strong>
              <span className="muted">{roleLabel[c.role]}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function Conversation({ me, contact, onBack }: { me: Profile; contact: Contact; onBack: () => void }) {
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const endRef = useRef<HTMLDivElement>(null)

  // Gespräch öffnen und bisherige Nachrichten laden
  useEffect(() => {
    let cancelled = false
    supabase.rpc('open_conversation', { other: contact.id }).then(async ({ data, error }) => {
      if (cancelled) return
      if (error || !data) {
        setError('Gespräch konnte nicht geöffnet werden.')
        return
      }
      const id = data as string
      setConversationId(id)
      const { data: rows } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', id)
        .order('created_at', { ascending: true })
        .limit(500)
      if (!cancelled) setMessages((rows as Message[]) ?? [])
    })
    return () => { cancelled = true }
  }, [contact.id])

  // Neue Nachrichten in Echtzeit empfangen
  useEffect(() => {
    if (!conversationId) return
    const channel = supabase
      .channel(`conv-${conversationId}`)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const m = payload.new as Message
          setMessages((prev) => (prev.some((p) => p.id === m.id) ? prev : [...prev, m]))
        })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [conversationId])

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [messages])

  async function send(e: FormEvent) {
    e.preventDefault()
    const body = draft.trim()
    if (!body || !conversationId) return
    setDraft('')
    const { data, error } = await supabase
      .from('messages')
      .insert({ conversation_id: conversationId, sender_id: me.id, body })
      .select()
      .single()
    if (error) {
      setError('Nachricht konnte nicht gesendet werden.')
      setDraft(body)
      return
    }
    const m = data as Message
    setMessages((prev) => (prev.some((p) => p.id === m.id) ? prev : [...prev, m]))
  }

  return (
    <div className="conversation">
      <div className="conv-head">
        <button className="icon-btn" onClick={onBack} aria-label="Zurück"><Icon name="back" /></button>
        <span className="list-text">
          <strong>{contact.full_name}</strong>
          <span className="muted">{roleLabel[contact.role]}</span>
        </span>
      </div>

      <div className="messages">
        {messages.length === 0 && <p className="muted center">Noch keine Nachrichten. Schreib die erste!</p>}
        {messages.map((m) => (
          <div key={m.id} className={`bubble ${m.sender_id === me.id ? 'mine' : 'theirs'}`}>
            <span>{m.body}</span>
            <time>{formatTime(m.created_at)}</time>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {error && <p className="error">{error}</p>}

      <form className="composer" onSubmit={send}>
        <label className="sr-only" htmlFor="msg">Nachricht</label>
        <input id="msg" value={draft} onChange={(e) => setDraft(e.target.value)}
          placeholder="Nachricht schreiben…" autoComplete="off" maxLength={4000} />
        <button className="send" aria-label="Senden" disabled={!draft.trim()}><Icon name="send" size={20} /></button>
      </form>
    </div>
  )
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('') || '?'
}

function formatTime(iso: string) {
  const d = new Date(iso)
  const today = new Date().toDateString() === d.toDateString()
  return today
    ? d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}
