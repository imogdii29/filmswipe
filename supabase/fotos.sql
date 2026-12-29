-- FilmSwipe: eigene Bilder zu Filmen. Einmal in Supabase im "SQL Editor" ausführen.
-- Legt einen PRIVATEN Speicher an. Jedes Konto kommt nur an seinen eigenen Ordner (Name = Konto-Kennung).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "eigene Fotos lesen"     on storage.objects;
drop policy if exists "eigene Fotos hochladen" on storage.objects;
drop policy if exists "eigene Fotos ersetzen"  on storage.objects;
drop policy if exists "eigene Fotos löschen"   on storage.objects;

create policy "eigene Fotos lesen"     on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "eigene Fotos hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "eigene Fotos ersetzen"  on storage.objects for update to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "eigene Fotos löschen"   on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
