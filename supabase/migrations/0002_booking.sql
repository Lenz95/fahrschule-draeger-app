-- Fahrschule Dräger App – Version 0.2: Terminbuchung und Anfragen
-- Nach 0001_init.sql einmal komplett im Supabase SQL Editor ausführen.

-- Einstellungen der Fahrschule (genau eine Zeile) ---------------------
create table public.settings (
  id                 boolean primary key default true check (id),
  cancel_hours       int not null default 24 check (cancel_hours between 0 and 168),
  max_open_bookings  int not null default 3 check (max_open_bookings between 1 and 20)
);
insert into public.settings default values;

alter table public.settings enable row level security;
create policy "Einstellungen lesen" on public.settings for select using (auth.uid() is not null);
create policy "Büro ändert Einstellungen" on public.settings for update using (public.my_role() = 'admin');

-- Arten von Fahrstunden ------------------------------------------------
create type public.lesson_kind as enum ('uebung', 'ueberland', 'autobahn', 'nacht');

-- Fahrstunden-Slots: vom Fahrlehrer freigegeben, vom Schüler gebucht --
create table public.slots (
  id            uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.profiles (id) on delete cascade,
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  kind          public.lesson_kind not null default 'uebung',
  student_id    uuid references public.profiles (id) on delete set null,
  booked_at     timestamptz,
  note          text not null default '',
  created_at    timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index slots_instructor_idx on public.slots (instructor_id, starts_at);
create index slots_student_idx on public.slots (student_id, starts_at);

-- Doppelbelegung eines Fahrlehrers verhindern
create extension if not exists btree_gist;
alter table public.slots add constraint slots_no_overlap
  exclude using gist (instructor_id with =, tstzrange(starts_at, ends_at) with &&);

alter table public.slots enable row level security;

-- Lesen: Fahrlehrer eigene, Schüler freie Slots ihres Fahrlehrers und eigene Buchungen, Büro alle.
create policy "Slots lesen" on public.slots for select using (
  instructor_id = auth.uid()
  or student_id = auth.uid()
  or public.my_role() = 'admin'
  or (student_id is null
      and instructor_id = (select p.instructor_id from public.profiles p where p.id = auth.uid()))
);

-- Anlegen, ändern, löschen: nur der Fahrlehrer selbst (oder das Büro).
create policy "Slots anlegen" on public.slots for insert with check (
  public.my_role() in ('instructor', 'admin') and (instructor_id = auth.uid() or public.my_role() = 'admin')
);
create policy "Slots ändern" on public.slots for update using (
  instructor_id = auth.uid() or public.my_role() = 'admin'
);
create policy "Slots löschen" on public.slots for delete using (
  instructor_id = auth.uid() or public.my_role() = 'admin'
);

-- Anfragen mit Wunschzeit -----------------------------------------------
create type public.request_status as enum ('pending', 'accepted', 'declined', 'withdrawn');

create table public.lesson_requests (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null references public.profiles (id) on delete cascade,
  instructor_id uuid not null references public.profiles (id) on delete cascade,
  kind          public.lesson_kind not null default 'uebung',
  wish          text not null check (char_length(wish) between 1 and 200),
  note          text not null default '' check (char_length(note) <= 1000),
  status        public.request_status not null default 'pending',
  answer        text not null default '',
  slot_id       uuid references public.slots (id) on delete set null,
  created_at    timestamptz not null default now(),
  answered_at   timestamptz
);
create index requests_instructor_idx on public.lesson_requests (instructor_id, status);

alter table public.lesson_requests enable row level security;

create policy "Anfragen lesen" on public.lesson_requests for select using (
  student_id = auth.uid() or instructor_id = auth.uid() or public.my_role() = 'admin'
);

-- Schüler stellen Anfragen nur an ihren eigenen Fahrlehrer.
create policy "Anfrage stellen" on public.lesson_requests for insert with check (
  student_id = auth.uid()
  and status = 'pending'
  and instructor_id = (select p.instructor_id from public.profiles p where p.id = auth.uid())
);
-- Ändern nur über die Funktionen unten.

-- Hilfsfunktion: Nachricht im Chat zwischen Schüler und Fahrlehrer ablegen
create function public.post_system_message(p_student uuid, p_staff uuid, p_sender uuid, p_body text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare conv uuid;
begin
  insert into public.conversations (student_id, staff_id) values (p_student, p_staff)
  on conflict (student_id, staff_id) do nothing;
  select id into conv from public.conversations where student_id = p_student and staff_id = p_staff;
  insert into public.messages (conversation_id, sender_id, body) values (conv, p_sender, p_body);
end;
$$;
revoke execute on function public.post_system_message(uuid, uuid, uuid, text) from public, anon, authenticated;

-- Datum hübsch für Chat-Nachrichten
create function public.fmt_slot(ts timestamptz)
returns text language sql immutable as $$
  select to_char(ts at time zone 'Europe/Berlin', 'DD.MM. "um" HH24:MI "Uhr"');
$$;

-- Schüler bucht einen freien Slot ---------------------------------------
create function public.book_slot(p_slot uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me public.profiles;
  s  public.slots;
  open_count int;
  max_open int;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.role is distinct from 'student' then raise exception 'Nur Fahrschüler können buchen'; end if;

  select * into s from public.slots where id = p_slot for update;
  if not found then raise exception 'Termin nicht gefunden'; end if;
  if s.instructor_id is distinct from me.instructor_id then raise exception 'Nicht dein Fahrlehrer'; end if;
  if s.student_id is not null then raise exception 'Termin ist schon vergeben'; end if;
  if s.starts_at <= now() then raise exception 'Termin liegt in der Vergangenheit'; end if;

  select count(*) into open_count from public.slots where student_id = me.id and starts_at > now();
  select max_open_bookings into max_open from public.settings;
  if open_count >= max_open then
    raise exception 'Du hast schon % offene Buchungen', open_count;
  end if;

  update public.slots set student_id = me.id, booked_at = now() where id = p_slot;
  perform public.post_system_message(me.id, s.instructor_id, me.id,
    'Gebucht: Fahrstunde am ' || public.fmt_slot(s.starts_at));
end;
$$;

-- Schüler sagt ab (nur bis zur Absagefrist) ------------------------------
create function public.cancel_booking(p_slot uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  s public.slots;
  hours int;
begin
  select * into s from public.slots where id = p_slot for update;
  if not found or s.student_id is distinct from auth.uid() then raise exception 'Termin nicht gefunden'; end if;
  select cancel_hours into hours from public.settings;
  if s.starts_at - now() < make_interval(hours => hours) then
    raise exception 'Absage nur bis % Stunden vorher möglich. Bitte schreib deinem Fahrlehrer.', hours;
  end if;
  update public.slots set student_id = null, booked_at = null where id = p_slot;
  perform public.post_system_message(auth.uid(), s.instructor_id, auth.uid(),
    'Abgesagt: Fahrstunde am ' || public.fmt_slot(s.starts_at));
end;
$$;

-- Fahrlehrer beantwortet eine Anfrage ------------------------------------
create function public.answer_request(
  p_request uuid, p_accept boolean, p_starts_at timestamptz default null,
  p_minutes int default 90, p_answer text default ''
)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  r public.lesson_requests;
  new_slot uuid;
begin
  select * into r from public.lesson_requests where id = p_request for update;
  if not found or (r.instructor_id <> auth.uid() and public.my_role() <> 'admin') then
    raise exception 'Anfrage nicht gefunden';
  end if;
  if r.status <> 'pending' then raise exception 'Anfrage ist schon beantwortet'; end if;

  if p_accept then
    if p_starts_at is null or p_starts_at <= now() then raise exception 'Bitte einen Termin in der Zukunft wählen'; end if;
    insert into public.slots (instructor_id, starts_at, ends_at, kind, student_id, booked_at)
    values (r.instructor_id, p_starts_at, p_starts_at + make_interval(mins => p_minutes), r.kind, r.student_id, now())
    returning id into new_slot;
    update public.lesson_requests
      set status = 'accepted', slot_id = new_slot, answer = coalesce(p_answer, ''), answered_at = now()
      where id = p_request;
    perform public.post_system_message(r.student_id, r.instructor_id, auth.uid(),
      'Anfrage angenommen: Fahrstunde am ' || public.fmt_slot(p_starts_at)
      || case when coalesce(p_answer, '') <> '' then E'\n' || p_answer else '' end);
  else
    update public.lesson_requests
      set status = 'declined', answer = coalesce(p_answer, ''), answered_at = now()
      where id = p_request;
    perform public.post_system_message(r.student_id, r.instructor_id, auth.uid(),
      'Anfrage „' || r.wish || '“ leider nicht möglich.'
      || case when coalesce(p_answer, '') <> '' then E'\n' || p_answer else '' end);
  end if;
end;
$$;

-- Fahrlehrer sagt eine gebuchte Fahrstunde ab (Slot wird wieder frei) ----
create function public.staff_cancel_slot(p_slot uuid, p_reason text default '')
returns void
language plpgsql
security definer set search_path = public
as $$
declare s public.slots;
begin
  select * into s from public.slots where id = p_slot for update;
  if not found or (s.instructor_id <> auth.uid() and public.my_role() <> 'admin') then
    raise exception 'Termin nicht gefunden';
  end if;
  if s.student_id is null then return; end if;
  update public.slots set student_id = null, booked_at = null where id = p_slot;
  perform public.post_system_message(s.student_id, s.instructor_id, auth.uid(),
    'Fahrstunde am ' || public.fmt_slot(s.starts_at) || ' fällt leider aus.'
    || case when coalesce(p_reason, '') <> '' then E'\n' || p_reason else '' end);
end;
$$;

-- Schüler zieht eine offene Anfrage zurück --------------------------------
create function public.withdraw_request(p_request uuid)
returns void
language sql
security definer set search_path = public
as $$
  update public.lesson_requests set status = 'withdrawn', answered_at = now()
  where id = p_request and student_id = auth.uid() and status = 'pending';
$$;

-- Fahrlehrer sieht die Namen seiner Schüler in Slots und Anfragen
create function public.student_names()
returns table (id uuid, full_name text)
language sql stable
security definer set search_path = public
as $$
  select p.id, p.full_name from public.profiles p
  where p.role = 'student'
    and (p.instructor_id = auth.uid() or public.my_role() = 'admin');
$$;

-- Änderungen an Slots und Anfragen in Echtzeit ausliefern
alter publication supabase_realtime add table public.slots;
alter publication supabase_realtime add table public.lesson_requests;
