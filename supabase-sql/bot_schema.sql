-- Tables and columns for pickio-bot, the WhatsApp bot that imports the
-- distributor's product posts and forwards orders to the order group.
--
-- The bot uses the service-role key, so RLS doesn't apply to it. The
-- policies below only let dashboard admins read what it records.
--
-- Re-runnable. Apply after hidden_products.sql.

-- ── 1. Products: link to the distributor's name for restock matching ───

alter table public.products
  add column if not exists source_key text;

create unique index if not exists products_source_key_key
  on public.products (source_key);

-- ── 2. Every distributor post the bot has handled ──────────────────────
-- One row per WhatsApp message, so a post is never imported twice.

create table if not exists public.distributor_posts (
  wa_message_id text primary key,
  posted_at     timestamptz not null,
  caption       text,
  outcome       text not null check (outcome in ('created', 'updated', 'skipped', 'failed')),
  reason        text,
  parsed        jsonb,
  product_id    uuid references public.products (id) on delete set null,
  processed_at  timestamptz not null default now()
);

-- ── 3. Orders: hand-off to the distributor ─────────────────────────────
-- Existing orders are marked 'legacy' so the bot never sends them; only
-- orders placed after this runs start as 'queued'.

alter table public.orders
  add column if not exists distributor_status text not null default 'legacy';
alter table public.orders
  alter column distributor_status set default 'queued';

alter table public.orders
  drop constraint if exists orders_distributor_status_check;
alter table public.orders
  add constraint orders_distributor_status_check
  check (distributor_status in ('legacy', 'queued', 'sent', 'confirmed', 'out_of_stock', 'failed'));

alter table public.orders
  add column if not exists distributor_msg_id text,
  add column if not exists sent_to_distributor_at timestamptz,
  add column if not exists tracking_number text;

create index if not exists orders_distributor_queue_idx
  on public.orders (created_at)
  where distributor_status = 'queued';

-- Realtime: tell the bot the moment an order is inserted. Realtime still
-- applies RLS, so customers and the public can't receive other people's
-- orders through it; only the bot (service role) sees every insert.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;

-- ── 4. Messages from the distributor in the order group ────────────────

create table if not exists public.distributor_messages (
  wa_message_id text primary key,
  received_at   timestamptz not null,
  sender        text,
  body          text,
  quoted_msg_id text,
  order_id      uuid references public.orders (id) on delete set null,
  kind          text,
  details       jsonb,
  processed_at  timestamptz not null default now()
);

-- ── 5. Bot heartbeat (one row), read by the watchdog ───────────────────

create table if not exists public.bot_status (
  id            int primary key default 1 check (id = 1),
  last_seen     timestamptz,
  connection    text,
  note          text,
  alert_sent_at timestamptz
);

-- Last month the owner was reminded to ask for payment ("2026-12").
alter table public.bot_status
  add column if not exists payment_reminder_month text;

insert into public.bot_status (id) values (1) on conflict (id) do nothing;

-- ── 6. RLS: dashboard admins can read; only the bot writes ─────────────

alter table public.distributor_posts    enable row level security;
alter table public.distributor_messages enable row level security;
alter table public.bot_status           enable row level security;

drop policy if exists "Admins can read distributor_posts" on public.distributor_posts;
create policy "Admins can read distributor_posts"
on public.distributor_posts for select to authenticated
using (public.current_admin_role() is not null);

drop policy if exists "Admins can read distributor_messages" on public.distributor_messages;
create policy "Admins can read distributor_messages"
on public.distributor_messages for select to authenticated
using (public.current_admin_role() is not null);

drop policy if exists "Admins can read bot_status" on public.bot_status;
create policy "Admins can read bot_status"
on public.bot_status for select to authenticated
using (public.current_admin_role() is not null);
