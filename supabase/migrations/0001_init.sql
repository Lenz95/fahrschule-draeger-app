-- Fahrschule Dräger App – Version 0.1: Profile, Rollen, Chat
-- Einmal komplett im Supabase SQL Editor ausführen.

-- Rollen --------------------------------------------------------------
create type public.user_role as enum ('student', 'instructor', 'admin');

-- Profile: eine Zeile pro Nutzer -------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  full_name     text not null default '',
  role          public.user_role not null default 'student',
  instructor_id uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);

-- Profil automatisch anlegen, wenn ein Nutzer eingeladen wird
create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Hilfsfunktion: Rolle des angemeldeten Nutzers
create function public.my_role()
returns public.user_role
language sql stable
security definer set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

-- Gespräche und Nachrichten --------------------------------------------
create table public.conversations (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  staff_id   uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (student_id, staff_id)
);

create table public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id       uuid not null references public.profiles (id) on delete cascade,
  body            text not null check (char_length(body) between 1 and 4000),
  created_at      timestamptz not null default now()
);

create index messages_conversation_idx on public.messages (conversation_id, created_at);

-- Zugriffsregeln (Row Level Security) ---------------------------------
alter table public.profiles      enable row level security;
alter table public.conversations enable row level security;
alter table public.messages      enable row level security;

-- Profile: jeder sieht sich selbst, das Büro sieht alle.
create policy "eigenes Profil lesen" on public.profiles
  for select using (id = auth.uid() or public.my_role() = 'admin');

-- Nur den eigenen Namen ändern; Rolle und Fahrlehrer ändert nur das Büro.
create policy "eigenes Profil ändern" on public.profiles
  for update using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select p.role from public.profiles p where p.id = auth.uid())
    and instructor_id is not distinct from (select p.instructor_id from public.profiles p where p.id = auth.uid())
  );

create policy "Büro verwaltet Profile" on public.profiles
  for update using (public.my_role() = 'admin');

-- Gespräche: nur die beiden Beteiligten und das Büro.
create policy "eigene Gespräche lesen" on public.conversations
  for select using (auth.uid() in (student_id, staff_id) or public.my_role() = 'admin');

-- Nachrichten: lesen und schreiben nur in eigenen Gesprächen.
create policy "Nachrichten lesen" on public.messages
  for select using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (auth.uid() in (c.student_id, c.staff_id) or public.my_role() = 'admin')
    )
  );

create policy "Nachrichten schreiben" on public.messages
  for insert with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and auth.uid() in (c.student_id, c.staff_id)
    )
  );

-- Kontakte: wen darf ich anschreiben? ---------------------------------
-- Schüler: eigener Fahrlehrer + Büro. Fahrlehrer: eigene Schüler + Büro.
-- Büro: alle Schüler und Fahrlehrer.
create function public.my_contacts()
returns table (id uuid, full_name text, role public.user_role)
language sql stable
security definer set search_path = public
as $$
  with me as (select * from public.profiles where id = auth.uid())
  select p.id, p.full_name, p.role
  from public.profiles p, me
  where p.id <> me.id
    and (
      (me.role = 'student'    and (p.id = me.instructor_id or p.role = 'admin'))
   or (me.role = 'instructor' and ((p.role = 'student' and p.instructor_id = me.id) or p.role = 'admin'))
   or (me.role = 'admin')
    )
  order by p.role desc, p.full_name;
$$;

-- Gespräch mit einem Kontakt öffnen (oder anlegen) --------------------
create function public.open_conversation(other uuid)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  me_role    public.user_role := public.my_role();
  other_role public.user_role;
  s uuid;
  t uuid;
  conv uuid;
begin
  if not exists (select 1 from public.my_contacts() c where c.id = other) then
    raise exception 'Kein Kontakt';
  end if;

  select role into other_role from public.profiles where id = other;

  if me_role = 'student' then
    s := auth.uid(); t := other;
  elsif other_role = 'student' then
    s := other; t := auth.uid();
  else
    -- Fahrlehrer und Büro untereinander: kleinere ID als "student_id"
    s := least(auth.uid(), other); t := greatest(auth.uid(), other);
  end if;

  insert into public.conversations (student_id, staff_id)
  values (s, t)
  on conflict (student_id, staff_id) do nothing;

  select id into conv from public.conversations where student_id = s and staff_id = t;
  return conv;
end;
$$;

-- Neue Nachrichten in Echtzeit ausliefern
alter publication supabase_realtime add table public.messages;
