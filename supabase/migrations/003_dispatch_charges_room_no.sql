-- =====================================================================
-- ShopBook: dispatch charges (GST, packing, commission) + Room No on stock entries
-- Run once in Supabase Dashboard → SQL Editor → New query → Run.
-- Safe to re-run. Existing entries get 0 / empty, so old balances do not change.
-- =====================================================================

-- Dispatch: Goods value (amount) + GST + Packing are debit (customer owes more);
-- Commission is credit (reduces what the customer owes).
alter table public.ledger_entries add column if not exists gst numeric not null default 0 check (gst >= 0);
alter table public.ledger_entries add column if not exists packing numeric not null default 0 check (packing >= 0);
alter table public.ledger_entries add column if not exists commission numeric not null default 0 check (commission >= 0);

-- Stock inward / outward: Room No typed in manually.
alter table public.stock_movements add column if not exists room_no text not null default '';

-- Make the API see the new columns right away.
notify pgrst, 'reload schema';
