-- Weekly reminder of orders still "shipped" after 7 days (pickio-bot,
-- src/shippedCheck.ts). Remembers the Monday of the last week checked.
alter table public.bot_status
  add column if not exists shipped_check_week text;
