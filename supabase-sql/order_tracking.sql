-- Customers see the courier tracking number on their order page.
-- Same view as security_hardening.sql section 3, with tracking_number added
-- at the end (create or replace view can only append columns).

create or replace view public.orders_public
with (security_invoker = false) as
select
  o.id,
  o.user_id,
  o.created_at,
  clean.items,
  o.pre_discount_subtotal,
  o.subtotal,
  o.discount,
  o.shipping,
  o.total,
  o.customer_name,
  o.address,
  o.district,
  o.phone1,
  o.phone2,
  o.payment_method,
  o.status,
  o.status_log,
  o.tracking_number
from public.orders o
cross join lateral (
  select jsonb_agg((i.value - 'profit') - 'original_price') as items
  from jsonb_array_elements(o.items) as i(value)
) clean
where o.user_id = auth.uid();

revoke all on public.orders_public from anon, authenticated;
grant select on public.orders_public to authenticated;
