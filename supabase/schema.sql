-- =====================================================================
-- ShopBook — Supabase schema
-- Run this once in Supabase Dashboard → SQL Editor → New query → Run.
-- Safe to re-run (uses IF NOT EXISTS / OR REPLACE).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Users & roles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'owner' check (role in ('owner', 'staff')),
  created_at timestamptz not null default now()
);

-- New auth user → profile. Owner-only app: every login is an 'owner' with full access.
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'owner');
$$;

-- ---------- Stock ----------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  company text not null default '',
  items_per_case integer not null default 1 check (items_per_case > 0),
  opening_cases numeric not null default 0,
  low_stock_cases numeric not null default 10,
  created_at timestamptz not null default now()
);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null check (category in ('local', 'north', 'factory')),
  phone text not null default '',
  address text not null default '',
  opening_balance numeric not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  date date not null,
  type text not null check (type in ('dispatch', 'purchase', 'payment')),
  amount numeric not null check (amount >= 0),
  mode text not null default '',
  reference text not null default '',
  description text not null default '',
  gst numeric not null default 0 check (gst >= 0),
  packing numeric not null default 0 check (packing >= 0),
  commission numeric not null default 0 check (commission >= 0),
  discount numeric not null default 0 check (discount >= 0),
  created_at timestamptz not null default now()
);
create index if not exists ledger_customer_date on public.ledger_entries (customer_id, date);
create index if not exists ledger_date on public.ledger_entries (date);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  product_id uuid not null references public.products(id) on delete restrict,
  type text not null check (type in ('in', 'out')),
  cases numeric not null default 0,
  items_per_case integer not null default 1,
  quantity numeric not null default 0,
  amount numeric not null default 0,
  discount numeric not null default 0 check (discount >= 0),
  party text not null default '',
  notes text not null default '',
  room_no text not null default '',
  customer_id uuid references public.customers(id) on delete set null,
  ledger_entry_id uuid references public.ledger_entries(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists moves_product_date on public.stock_movements (product_id, date);
create index if not exists moves_date on public.stock_movements (date);

-- ---------- Staff ----------
create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null default '',
  pay_type text not null check (pay_type in ('monthly', 'daily')),
  salary numeric not null default 0,
  active boolean not null default true,
  joined_on date,
  created_at timestamptz not null default now()
);

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  date date not null,
  status text not null check (status in ('full', 'half', 'leave')),
  created_at timestamptz not null default now(),
  unique (employee_id, date)
);

create table if not exists public.salary_payments (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  month text not null, -- YYYY-MM
  amount numeric not null,
  paid_on date not null,
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- Settings & notifications ----------
-- Employee advances: money given, and amounts taken back (usually from salary).
create table if not exists public.salary_advances (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  date date not null default current_date,
  type text not null check (type in ('given', 'deducted')),
  amount numeric not null check (amount > 0),
  notes text not null default '',
  salary_payment_id uuid references public.salary_payments(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists salary_advances_employee on public.salary_advances (employee_id, date);

create table if not exists public.settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb
);

-- Notifications are queued here. Sending (SMS / WhatsApp) is added later via an Edge Function.
create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  event text not null,
  message text not null,
  recipients text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  created_at timestamptz not null default now()
);

-- ---------- Row Level Security ----------
-- Logged-in users (owner + staff) can view and add entries.
-- Only the OWNER can edit or delete (access control for correcting wrong entries).
do $$
declare t text;
begin
  foreach t in array array['products','customers','ledger_entries','stock_movements','employees','attendance','salary_payments','salary_advances','notification_outbox']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "read_%1$s" on public.%1$I', t);
    execute format('drop policy if exists "insert_%1$s" on public.%1$I', t);
    execute format('drop policy if exists "update_%1$s" on public.%1$I', t);
    execute format('drop policy if exists "delete_%1$s" on public.%1$I', t);
    execute format('create policy "read_%1$s" on public.%1$I for select to authenticated using (true)', t);
    execute format('create policy "insert_%1$s" on public.%1$I for insert to authenticated with check (true)', t);
    execute format('create policy "update_%1$s" on public.%1$I for update to authenticated using (public.is_owner()) with check (public.is_owner())', t);
    execute format('create policy "delete_%1$s" on public.%1$I for delete to authenticated using (public.is_owner())', t);
  end loop;
end $$;

-- Attendance is saved with upsert (insert or update), so staff may update attendance too.
drop policy if exists "update_attendance" on public.attendance;
create policy "update_attendance" on public.attendance for update to authenticated using (true) with check (true);

-- Settings: everyone reads, only owner writes.
alter table public.settings enable row level security;
drop policy if exists "read_settings" on public.settings;
drop policy if exists "write_settings" on public.settings;
create policy "read_settings" on public.settings for select to authenticated using (true);
create policy "write_settings" on public.settings for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- Profiles: users read their own profile, owner reads/updates all.
alter table public.profiles enable row level security;
drop policy if exists "read_profiles" on public.profiles;
drop policy if exists "owner_update_profiles" on public.profiles;
create policy "read_profiles" on public.profiles for select to authenticated using (id = auth.uid() or public.is_owner());
create policy "owner_update_profiles" on public.profiles for update to authenticated using (public.is_owner()) with check (public.is_owner());

-- ---------- Table access for logged-in users ----------
-- Newer Supabase projects do not grant this automatically ("permission denied for table ...").
-- Row Level Security above still decides who may edit / delete.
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

notify pgrst, 'reload schema';
