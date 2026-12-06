-- Numbers given for a discount don't stay on orders for ever. Owner request (6 December 2026).
-- The full number is needed only for staff to confirm it at the counter; after 30 days it is
-- erased from the order. The hash stays, so "once per number" and the guest list's order
-- history keep working. Guests who joined the offers list keep their number there, with
-- their consent, until they leave the list.

create index orders_phone_age_idx on public.orders (created_at) where guest_phone is not null;

-- Erases the full number from orders older than p_days; returns how many were cleared.
create function app.clear_old_order_phones(p_days integer default 30) returns integer
language sql volatile security definer set search_path = '' as $$
  with cleared as (
    update public.orders set guest_phone = null
    where guest_phone is not null and created_at < now() - make_interval(days => greatest(p_days, 1))
    returning 1)
  select count(*)::integer from cleared;
$$;
revoke all on function app.clear_old_order_phones(integer) from public;

-- Daily at 03:00 India time (21:30 UTC), with Supabase's scheduler. Plain Postgres without
-- pg_cron (the local test runner) skips this; the function is tested there directly.
do $$
begin
  if current_setting('shared_preload_libraries', true) like '%pg_cron%' then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('grwsure-clear-order-phones', '30 21 * * *', 'select app.clear_old_order_phones(30)');
  end if;
end;
$$;

-- Anything already past 30 days is cleared now.
select app.clear_old_order_phones(30);
