-- ShopBook update 005: Purchase transactions, Discount, Employee advances.
-- Run once in Supabase → SQL Editor → New query → Run. Safe to run again.

-- 1. A "purchase" transaction type (goods bought from a factory / supplier).
alter table public.ledger_entries drop constraint if exists ledger_entries_type_check;
alter table public.ledger_entries add constraint ledger_entries_type_check check (type in ('dispatch', 'purchase', 'payment'));

-- 2. Discount on dispatches and purchases (reduces the balance, like commission).
alter table public.ledger_entries add column if not exists discount numeric not null default 0 check (discount >= 0);

-- 3. Purchases that were saved from Stock In before this update were stored as "dispatch". Mark them as purchases.
update public.ledger_entries l
set type = 'purchase'
where l.type = 'dispatch'
  and exists (select 1 from public.stock_movements m where m.ledger_entry_id = l.id and m.type = 'in');

-- 4. Employee advances: money given, and amounts taken back (usually from salary).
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

alter table public.salary_advances enable row level security;
drop policy if exists "read_salary_advances" on public.salary_advances;
drop policy if exists "insert_salary_advances" on public.salary_advances;
drop policy if exists "update_salary_advances" on public.salary_advances;
drop policy if exists "delete_salary_advances" on public.salary_advances;
create policy "read_salary_advances" on public.salary_advances for select to authenticated using (true);
create policy "insert_salary_advances" on public.salary_advances for insert to authenticated with check (true);
create policy "update_salary_advances" on public.salary_advances for update to authenticated using (public.is_owner()) with check (public.is_owner());
create policy "delete_salary_advances" on public.salary_advances for delete to authenticated using (public.is_owner());

grant select, insert, update, delete on public.salary_advances to authenticated;

-- Make the app see the changes straight away.
notify pgrst, 'reload schema';
