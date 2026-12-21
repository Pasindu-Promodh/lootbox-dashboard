-- Hidden products: kept in the database and the dashboard, but not shown on
-- the storefront and not orderable.
--
-- First use: hide products whose delivery charge is above the flat Rs 350
-- the checkout charges, until per-product delivery fees exist.
--
-- Re-runnable. Apply after security_hardening.sql. Run it in steps:
-- step 1, check the preview list, then step 2.

-- ── 1. Add the column and filter it out of the public view ─────────────

alter table public.products
  add column if not exists hidden boolean not null default false;

create or replace view public.products_public
with (security_invoker = false) as
select
  id,
  name,
  description,
  images,
  category,
  sub_category,
  pre_discount_price,
  price,
  discount,
  featured,
  in_stock,
  on_sale,
  sold_count,
  added_date,
  stock
from public.products
where not hidden;

revoke all on public.products_public from anon, authenticated;
grant select on public.products_public to anon, authenticated;

-- Preview: products that mention a delivery charge other than 350.
-- Check this list before running step 2.
select id, name
from public.products
where (name || ' ' || coalesce(description, '')) ~* 'delivery'
  and (name || ' ' || coalesce(description, '')) !~* 'delivery\D{0,20}350\b'
order by name;

-- ── 2. Hide them ───────────────────────────────────────────────────────

update public.products
set hidden = true
where (name || ' ' || coalesce(description, '')) ~* 'delivery'
  and (name || ' ' || coalesce(description, '')) !~* 'delivery\D{0,20}350\b';
