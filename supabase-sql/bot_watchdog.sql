-- Watchdog for pickio-bot. Every 15 minutes the database checks the bot's
-- last heartbeat (bot_status.last_seen) and alerts the owner on Telegram:
--   - offline for 30 minutes (PC off, power cut, no internet, WhatsApp down)
--   - offline for 10 days (WhatsApp may log the bot out if it stays away)
--   - back online after an alert
-- Each alert is sent once per outage.
--
-- Needs two Vault secrets, created separately (not in this file):
--   telegram_bot_token, telegram_chat_id
--
-- Re-runnable. Apply after bot_schema.sql.

create extension if not exists pg_net;
create extension if not exists pg_cron;

alter table public.bot_status
  add column if not exists alert_level text;

create or replace function public.bot_watchdog()
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  s       public.bot_status;
  level   text;
  msg     text;
  token   text := (select decrypted_secret from vault.decrypted_secrets where name = 'telegram_bot_token');
  chat_id text := (select decrypted_secret from vault.decrypted_secrets where name = 'telegram_chat_id');
begin
  select * into s from public.bot_status where id = 1;
  if s.last_seen is null or token is null or chat_id is null then
    return; -- bot never ran, or Telegram not set up
  end if;

  level := case
    when now() - s.last_seen > interval '10 days'    then 'long_offline'
    when now() - s.last_seen > interval '30 minutes' then 'offline'
  end;

  if level is not distinct from s.alert_level then
    return; -- nothing new to say
  end if;

  msg := case level
    when 'offline' then format(
      '🔴 pickio-bot has been offline since %s. Is the PC on and connected? New orders wait in the queue until it''s back.',
      to_char(s.last_seen at time zone 'Asia/Colombo', 'DD Mon HH24:MI'))
    when 'long_offline' then
      '🔴 pickio-bot has been offline for 10 days. Start it soon, or WhatsApp may log it out and you''ll need to scan the QR code again.'
    else
      '✅ pickio-bot is back online.'
  end;

  perform net.http_post(
    url     := 'https://api.telegram.org/bot' || token || '/sendMessage',
    body    := jsonb_build_object('chat_id', chat_id, 'text', msg),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );

  update public.bot_status set alert_level = level, alert_sent_at = now() where id = 1;
end;
$$;

revoke all on function public.bot_watchdog() from public, anon, authenticated;

select cron.unschedule('bot-watchdog')
where exists (select 1 from cron.job where jobname = 'bot-watchdog');

select cron.schedule('bot-watchdog', '*/15 * * * *', 'select public.bot_watchdog()');
