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

export type LessonKind = 'uebung' | 'ueberland' | 'autobahn' | 'nacht'

export const kindLabel: Record<LessonKind, string> = {
  uebung: 'Übungsfahrt',
  ueberland: 'Überlandfahrt',
  autobahn: 'Autobahnfahrt',
  nacht: 'Nachtfahrt',
}

export interface Slot {
  id: string
  instructor_id: string
  starts_at: string
  ends_at: string
  kind: LessonKind
  student_id: string | null
  booked_at: string | null
  note: string
}

export type RequestStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn'

export const statusLabel: Record<RequestStatus, string> = {
  pending: 'Wartet auf Antwort',
  accepted: 'Angenommen',
  declined: 'Abgelehnt',
  withdrawn: 'Zurückgezogen',
}

export interface LessonRequest {
  id: string
  student_id: string
  instructor_id: string
  kind: LessonKind
  wish: string
  note: string
  status: RequestStatus
  answer: string
  slot_id: string | null
  created_at: string
}

export interface Settings {
  cancel_hours: number
  max_open_bookings: number
}

/** Fehlermeldung aus der Datenbank in einen lesbaren Satz verwandeln. */
export function niceError(message: string | undefined): string {
  if (!message) return 'Das hat nicht geklappt. Bitte versuch es noch einmal.'
  if (message.includes('slots_no_overlap')) return 'Zu dieser Zeit gibt es schon einen Termin.'
  if (message.includes('row-level security')) return 'Dafür fehlt die Berechtigung.'
  return message
}
