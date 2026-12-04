-- Fix for "permission denied for table ..." on NEW Supabase projects.
-- Newer projects no longer give the app's logged-in role access to new tables automatically.
-- Run this once in Supabase → SQL Editor. Safe to run again. Row Level Security still decides who may edit/delete.

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.is_owner() to authenticated;

-- Logins created BEFORE this setup ran have no profile, so they are not treated as owner and
-- cannot save Settings (shop name shows as "My Shop") or edit / delete entries. Create the missing profiles.
insert into public.profiles (id, full_name, role)
select u.id, split_part(u.email, '@', 1), 'owner'
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

-- Make the app see the change straight away.
notify pgrst, 'reload schema';
