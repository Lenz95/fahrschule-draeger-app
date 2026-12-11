import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isConfigured = Boolean(url && anonKey)

// Ohne Konfiguration wird ein Platzhalter erzeugt; die App zeigt dann einen Hinweis.
export const supabase = createClient(url ?? 'http://localhost', anonKey ?? 'missing')

export type Role = 'student' | 'instructor' | 'admin'

export interface Profile {
  id: string
  full_name: string
  role: Role
  instructor_id: string | null
}

export interface Contact {
  id: string
  full_name: string
  role: Role
}

export interface Message {
  id: string
  conversation_id: string
  sender_id: string
  body: string
  created_at: string
}

export const roleLabel: Record<Role, string> = {
  student: 'Fahrschüler',
  instructor: 'Fahrlehrer',
  admin: 'Büro',
}
