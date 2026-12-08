-- Palm Water Twin, part 3: the private store for ownership documents.
-- Each owner uploads into a folder named after their user id. Only that
-- owner and the team can open the files. Nothing here is public.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ownership-documents',
  'ownership-documents',
  false,
  10485760, -- 10 MB
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Owners upload documents into their own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'ownership-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Owners and the team open documents"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'ownership-documents'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select private.is_team_member())
    )
  );

create policy "Owners and the team delete documents"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'ownership-documents'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select private.is_team_member())
    )
  );
