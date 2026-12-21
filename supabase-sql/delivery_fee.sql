-- Per-product delivery fee. Rs 350 is the default; bulky items cost more.
-- The checkout charges the fee of the product in the cart (one product per
-- order, delivery charged once per order).
--
-- Re-runnable. Apply after hidden_products.sql.

alter table public.products
  add column if not exists delivery_fee integer not null default 350
  check (delivery_fee > 0);

-- Same view as hidden_products.sql, plus delivery_fee at the end.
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
  stock,
  delivery_fee
from public.products
where not hidden;

revoke all on public.products_public from anon, authenticated;
grant select on public.products_public to anon, authenticated;
