-- V2.04 — traçabilité des opérations de réemballage, congélation et décongélation
create table if not exists public.haccp_product_movements (
  id uuid primary key default gen_random_uuid(),
  receipt_item_id uuid not null references public.haccp_receipt_items(id) on delete restrict,
  movement_type text not null check (movement_type in ('repack','freeze','thaw','use','discard')),
  operation_at timestamptz not null default now(),
  quantity numeric(10,3) not null check (quantity > 0),
  quantity_unit text not null default 'kg',
  packaging_type text,
  internal_label text,
  original_expiry_date date,
  internal_use_by date,
  storage_location text,
  notes text,
  recorded_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (internal_use_by is null or internal_use_by >= operation_at::date)
);
create index if not exists haccp_product_movements_item_date_idx
  on public.haccp_product_movements(receipt_item_id, operation_at desc);
alter table public.haccp_product_movements enable row level security;
drop policy if exists "Admins manage haccp product movements" on public.haccp_product_movements;
create policy "Admins manage haccp product movements"
on public.haccp_product_movements for all to authenticated
using (public.is_admin()) with check (public.is_admin());
