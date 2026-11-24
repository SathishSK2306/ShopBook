-- =====================================================================
-- ShopBook: switch to owner-only access (no Staff role)
-- Run once in Supabase Dashboard → SQL Editor → New query → Run.
-- Safe to re-run.
-- =====================================================================

-- 1. Every existing login becomes an owner.
update public.profiles set role = 'owner' where role <> 'owner';

-- 2. Every future login is created as an owner.
alter table public.profiles alter column role set default 'owner';

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    'owner'
  );
  return new;
end $$;

-- Check: every row below should show role = owner.
select p.full_name, u.email, p.role from public.profiles p join auth.users u on u.id = p.id;
