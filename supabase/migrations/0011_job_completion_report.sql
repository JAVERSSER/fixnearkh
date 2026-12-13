-- ─────────────────────────────────────────────────────────────
-- FixNear KH — save the technician's "Job done" summary and work photos
-- Run in Supabase Dashboard → SQL Editor after 0001–0010. Safe to re-run.
--
-- • jobs.completion_summary   "What did you do?" (optional, up to 500 chars)
-- • public.job_photos         one row per work photo (optional, up to 6)
-- • storage bucket job-photos private; files at <job id>/<random id>.<ext>
-- • submit_job_completion()   price + summary + photos in one step: the job
--                             moves to awaiting_confirmation only if every
--                             photo was really uploaded.
--
-- Who can see the photos: the job's own technician (signed in) and admins
-- with jobs.manage. The customer app has no sign-in yet, so its server reads
-- them with the service key, after checking the job is the customer's own
-- (apps/customer/lib/data.ts getWorkPhotos). Nothing here opens them to anon.
-- ─────────────────────────────────────────────────────────────

begin;

-- ---------- 1. Summary column ----------
alter table public.jobs add column if not exists completion_summary text;
alter table public.jobs drop constraint if exists jobs_completion_summary_check;
alter table public.jobs add constraint jobs_completion_summary_check
  check (completion_summary is null or char_length(completion_summary) between 1 and 500);

-- ---------- 2. Photos table ----------
create table if not exists public.job_photos (
  id           uuid primary key default gen_random_uuid(),
  job_id       text not null references public.jobs(id) on delete cascade,
  storage_path text not null unique,
  created_at   timestamptz not null default now()
);
create index if not exists job_photos_job_idx on public.job_photos(job_id, created_at);

-- ---------- 3. Who may read / upload ----------
create or replace function public.can_read_job_photos(p_job_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.jobs j
    where j.id = p_job_id and public.is_current_technician(j.technician_id)
  ) or public.admin_can('jobs.manage');
$$;

-- Uploads only while the job is being worked on, by its own technician.
create or replace function public.can_upload_job_photo(p_job_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.jobs j
    where j.id = p_job_id and j.status = 'working' and public.is_current_technician(j.technician_id)
  );
$$;

revoke all on function public.can_read_job_photos(text) from public, anon;
revoke all on function public.can_upload_job_photo(text) from public, anon;
grant execute on function public.can_read_job_photos(text) to authenticated;
grant execute on function public.can_upload_job_photo(text) to authenticated;

alter table public.job_photos enable row level security;
revoke all on public.job_photos from public, anon, authenticated;
grant select on public.job_photos to authenticated;

drop policy if exists "technician and admins read job photos" on public.job_photos;
create policy "technician and admins read job photos" on public.job_photos
  for select to authenticated using (public.can_read_job_photos(job_id));

-- ---------- 4. Storage bucket ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('job-photos', 'job-photos', false, 10485760,
    array['image/jpeg','image/png','image/webp','image/gif','image/avif','image/heic','image/heif'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "job photos: technician and admins read" on storage.objects;
create policy "job photos: technician and admins read" on storage.objects for select to authenticated
  using (bucket_id = 'job-photos' and public.can_read_job_photos((storage.foldername(name))[1]));

drop policy if exists "job photos: technician uploads while working" on storage.objects;
create policy "job photos: technician uploads while working" on storage.objects for insert to authenticated
  with check (bucket_id = 'job-photos' and public.can_upload_job_photo((storage.foldername(name))[1]));

-- ---------- 5. Submit completion ----------
create or replace function public.submit_job_completion(
  p_job_id      text,
  p_amount      numeric,
  p_summary     text default null,
  p_photo_paths text[] default '{}'
) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare
  v_job     public.jobs;
  v_path    text;
  v_paths   text[] := coalesce(p_photo_paths, '{}');
  v_summary text   := nullif(trim(coalesce(p_summary, '')), '');
begin
  if cardinality(v_paths) > 6 then raise exception 'Up to 6 photos' using errcode = '22023'; end if;
  if v_summary is not null and char_length(v_summary) > 500 then
    raise exception 'Summary is too long' using errcode = '22023';
  end if;

  foreach v_path in array v_paths loop
    if v_path !~ ('^' || p_job_id || '/[A-Za-z0-9-]+\.(jpg|png|webp|gif|avif|heic|heif)$') then
      raise exception 'Invalid photo path' using errcode = '22023';
    end if;
    if not exists (select 1 from storage.objects where bucket_id = 'job-photos' and name = v_path) then
      raise exception 'A photo was not uploaded' using errcode = 'P0002';
    end if;
  end loop;

  -- Same checks as the "Job done" button always had: own job, working → awaiting_confirmation, price > 0.
  v_job := public.transition_job(p_job_id, 'awaiting_confirmation', p_amount, null);

  update public.jobs set completion_summary = v_summary where id = p_job_id returning * into v_job;
  insert into public.job_photos (job_id, storage_path)
  select p_job_id, unnest(v_paths)
  on conflict (storage_path) do nothing;

  return v_job;
end;
$$;

revoke all on function public.submit_job_completion(text, numeric, text, text[]) from public, anon;
grant execute on function public.submit_job_completion(text, numeric, text, text[]) to authenticated;

commit;

notify pgrst, 'reload schema';
