import { useEffect, useRef } from 'react'
import { supabase } from './supabase'

/** Lädt neu, sobald sich in einer der Tabellen etwas ändert (Echtzeit). */
export function useLive(tables: string[], reload: () => void) {
  const ref = useRef(reload)
  ref.current = reload
  const key = tables.join(',')
  useEffect(() => {
    let channel = supabase.channel(`live-${key}-${Math.random().toString(36).slice(2)}`)
    for (const table of key.split(',')) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => ref.current())
    }
    channel.subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [key])
}
