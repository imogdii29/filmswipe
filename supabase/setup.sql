-- FilmSwipe: einmal in Supabase im "SQL Editor" ausführen.
-- Legt die Tabelle für die Daten jedes Kontos an. Dank Row Level Security
-- kann jeder Nutzer nur seine eigene Zeile lesen und schreiben.

create table if not exists public.user_state (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  state      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_state enable row level security;

drop policy if exists "eigene Daten lesen"   on public.user_state;
drop policy if exists "eigene Daten anlegen" on public.user_state;
drop policy if exists "eigene Daten ändern"  on public.user_state;

create policy "eigene Daten lesen"   on public.user_state for select using (auth.uid() = user_id);
create policy "eigene Daten anlegen" on public.user_state for insert with check (auth.uid() = user_id);
create policy "eigene Daten ändern"  on public.user_state for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Zugriff für angemeldete Nutzer erlauben (RLS oben sorgt dafür, dass es nur die eigene Zeile ist).
grant usage on schema public to authenticated;
grant select, insert, update on public.user_state to authenticated;
