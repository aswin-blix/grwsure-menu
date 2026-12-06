-- New-order notifications by Web Push. One row per browser (phone, tablet or computer) that
-- turned notifications on. When a guest places an order the server sends a push to every
-- device of that account's team and of GRWSURE staff; it arrives even when the admin is
-- closed or the phone is locked. Written and read only by the server (service role), after
-- it has checked who is signed in; signed-in users have no direct access.
create table public.push_subscriptions (
  -- The server accepts only browsers' push services (lib/push-message.mjs); plain http is
  -- allowed only on this machine, for the automated tests.
  endpoint text primary key check (length(endpoint) <= 1000 and endpoint ~ '^(https://|http://127\.0\.0\.1:[0-9]+/)'),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The browser's keys for encrypting what is sent (base64url).
  p256dh text not null check (length(p256dh) between 40 and 200),
  auth text not null check (length(auth) between 8 and 100),
  -- A short description such as "Android · Chrome", so people can tell devices apart.
  device text not null default '' check (length(device) <= 80),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;
