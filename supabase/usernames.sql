-- FilmSwipe: Benutzernamen. Einmal in Supabase im "SQL Editor" ausführen (nach setup.sql).
-- Jeder Benutzername gibt es nur einmal (Groß/klein egal). Anmelden geht dann mit E-Mail ODER Benutzername.
-- Die E-Mail zu einem Benutzernamen wird nur bei richtigem Passwort herausgegeben,
-- nach 8 falschen Versuchen ist der Name 15 Minuten gesperrt.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.usernames (
  username   text primary key check (username ~ '^[a-z0-9_.]{3,20}$'),
  user_id    uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  fails      int not null default 0,
  fail_at    timestamptz
);
alter table public.usernames enable row level security;   -- keine Policies: Zugriff nur über die Funktionen unten
revoke all on public.usernames from anon, authenticated;

-- Ist der Name noch frei?
create or replace function public.username_free(u text) returns boolean
language sql security definer set search_path = public stable as $$
  select not exists (select 1 from public.usernames where username = lower(trim(u)));
$$;

-- Eigener Benutzername
create or replace function public.my_username() returns text
language sql security definer set search_path = public stable as $$
  select username from public.usernames where user_id = auth.uid();
$$;

-- Benutzernamen festlegen oder ändern (nur für dich selbst)
create or replace function public.set_username(u text) returns text
language plpgsql security definer set search_path = public as $$
declare v text := lower(trim(u));
begin
  if auth.uid() is null then raise exception 'not_logged_in'; end if;
  if v !~ '^[a-z0-9_.]{3,20}$' then raise exception 'invalid_username'; end if;
  if exists (select 1 from public.usernames where username = v and user_id <> auth.uid()) then raise exception 'username_taken'; end if;
  delete from public.usernames where user_id = auth.uid() and username <> v;
  insert into public.usernames (username, user_id) values (v, auth.uid()) on conflict (username) do nothing;
  return v;
exception when unique_violation then raise exception 'username_taken';
end $$;

-- Anmeldung mit Benutzername: gibt die E-Mail nur zurück, wenn das Passwort stimmt
create or replace function public.login_email(u text, pw text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare r record;
begin
  select n.username, n.fails, n.fail_at, a.email, a.encrypted_password into r
    from public.usernames n join auth.users a on a.id = n.user_id
   where n.username = lower(trim(u));
  if not found then perform pg_sleep(0.3); return null; end if;
  if r.fails >= 8 and r.fail_at > now() - interval '15 minutes' then raise exception 'too_many_attempts'; end if;
  if r.encrypted_password is not null and r.encrypted_password <> '' and r.encrypted_password = extensions.crypt(pw, r.encrypted_password) then
    update public.usernames set fails = 0, fail_at = null where username = r.username;
    return r.email;
  end if;
  update public.usernames
     set fails = case when fail_at > now() - interval '15 minutes' then fails + 1 else 1 end, fail_at = now()
   where username = r.username;
  return null;
end $$;

-- Beim Registrieren: gewünschten Namen sofort reservieren (ist er vergeben, schlägt die Registrierung fehl)
create or replace function public.claim_username_on_signup() returns trigger
language plpgsql security definer set search_path = public as $$
declare v text := lower(trim(new.raw_user_meta_data->>'username'));
begin
  if v is not null and v <> '' then
    if v !~ '^[a-z0-9_.]{3,20}$' then raise exception 'invalid_username'; end if;
    insert into public.usernames (username, user_id) values (v, new.id);
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_username on auth.users;
create trigger on_auth_user_username after insert on auth.users
  for each row execute function public.claim_username_on_signup();

revoke execute on function public.username_free(text), public.my_username(), public.set_username(text),
  public.login_email(text, text) from public;
grant execute on function public.username_free(text), public.login_email(text, text) to anon, authenticated;
grant execute on function public.my_username(), public.set_username(text) to authenticated;
