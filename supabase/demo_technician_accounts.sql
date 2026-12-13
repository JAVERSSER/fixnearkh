-- ─────────────────────────────────────────────────────────────
-- FixNear KH — a demo login for EVERY technician on the map (NOT for production)
-- Run in Supabase Dashboard → SQL Editor AFTER seed.sql and 0002_communication.sql.
-- Run demo_accounts.sql first if you want its chats/jobs (t1 and t2 keep
-- demo.tech@ / demo.tech2@ from there).
--
-- For each technician that has no linked account yet, this creates a
-- confirmed account   demo.<technician id>@fixnear.test   (e.g. demo.t3@fixnear.test)
-- and links it to that technician. Technicians that already have an account
-- are left alone. Safe to re-run; new technicians added later get one too.
--
-- Password for every account:  FixNear#Demo2026
-- Sign in on the technician app (:3001).
-- ─────────────────────────────────────────────────────────────

do $$
declare
  t      record;
  v_uid  uuid;
  v_mail text;
begin
  if to_regprocedure('public.link_technician_account(text,text)') is null then
    raise exception 'Run supabase/migrations/0002_communication.sql first (accounts, chat, calls).';
  end if;

  for t in
    select tech.id, tech.name from public.technicians tech
    where not exists (select 1 from public.profiles p where p.technician_id = tech.id)
    order by tech.created_at, tech.id
  loop
    v_mail := 'demo.' || lower(regexp_replace(t.id, '[^a-zA-Z0-9]+', '-', 'g')) || '@fixnear.test';
    select id into v_uid from auth.users where lower(email) = v_mail;

    if v_uid is null then
      v_uid := gen_random_uuid();
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change,
        email_change_token_current, phone_change, phone_change_token, reauthentication_token
      ) values (
        '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_mail,
        extensions.crypt('FixNear#Demo2026', extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('display_name', t.name, 'email_verified', true),
        now(), now(), '', '', '', '', '', '', '', ''
      );
      insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), v_uid, v_uid::text, 'email',
              jsonb_build_object('sub', v_uid::text, 'email', v_mail, 'email_verified', true, 'phone_verified', false),
              now(), now(), now());
    end if;

    -- The on_auth_user_created trigger normally makes this; make sure.
    insert into public.profiles (id, display_name) values (v_uid, left(t.name, 80))
    on conflict (id) do update set display_name = excluded.display_name;

    perform public.link_technician_account(v_mail, t.id);
  end loop;
end $$;

-- Every technician and the email to sign in with (password FixNear#Demo2026).
select t.id as technician, t.name, u.email
from public.technicians t
left join public.profiles p on p.technician_id = t.id
left join auth.users u on u.id = p.id
order by length(t.id), t.id;
