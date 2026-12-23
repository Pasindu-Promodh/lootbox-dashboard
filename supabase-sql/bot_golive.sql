-- Bot go-live: owner order alerts, order group set by the bot,
-- why a product is hidden, and similar-name product lookup.

-- 1. Owner gets a WhatsApp message for every new order, once.
alter table public.orders add column if not exists owner_notified_at timestamptz;
update public.orders set owner_notified_at = created_at where owner_notified_at is null;

-- 2. The bot finds the order group itself and remembers it here.
alter table public.bot_status add column if not exists order_group_jid text;

-- 3. Why a product is hidden. The bot unhides a product when a distributor
--    post fixes the reason ('unverified delivery fee', 'no price');
--    'wholesale' and anything set by hand stay hidden.
alter table public.products add column if not exists hidden_reason text;

-- 4. Similar-name lookup, so reposts with slightly different wording
--    update the existing product instead of creating a duplicate.
create extension if not exists pg_trgm with schema extensions;
create index if not exists products_name_trgm on public.products
  using gin (lower(name) extensions.gin_trgm_ops);

create or replace function public.similar_products(q text, n int default 5)
returns table (id uuid, name text, original_price numeric, hidden boolean, score real)
language sql stable
set search_path = public, extensions
as $$
  select p.id, p.name, p.original_price, p.hidden,
         extensions.similarity(lower(p.name), lower(q)) as score
  from public.products p
  where extensions.similarity(lower(p.name), lower(q)) > 0.2
  order by score desc
  limit n;
$$;
revoke all on function public.similar_products(text, int) from public, anon, authenticated;
grant execute on function public.similar_products(text, int) to service_role;
