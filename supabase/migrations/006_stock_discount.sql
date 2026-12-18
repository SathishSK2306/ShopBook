-- 006: Discount on Stock In / Stock Out entries that are not linked to an account
-- (walk-in sales). With an account, the discount is saved on the account entry.
-- Run once in Supabase → SQL Editor. Safe to run again.

alter table public.stock_movements
  add column if not exists discount numeric not null default 0 check (discount >= 0);

notify pgrst, 'reload schema';
