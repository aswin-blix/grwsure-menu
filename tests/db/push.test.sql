-- New-order notifications: the devices table is for the server only. Any failure raises.
\set ON_ERROR_STOP on

create schema t;
create function t.eq(actual bigint, expected bigint, msg text) returns void language plpgsql as $$
begin if actual is distinct from expected then
  raise exception 'TEST FAILED: % (expected %, got %)', msg, expected, actual; end if; end $$;
create function t.raises(stmt text, code text, msg text) returns void language plpgsql as $$
begin
  execute stmt;
  raise exception 'TEST FAILED: % (no error)', msg;
exception when others then
  if sqlstate like 'P0001' and sqlerrm like 'TEST FAILED%' then raise; end if;
  if sqlstate <> code then raise exception 'TEST FAILED: % (expected %, got %: %)', msg, code, sqlstate, sqlerrm; end if;
end $$;
grant usage on schema t to anon, authenticated, service_role;
grant execute on all functions in schema t to anon, authenticated, service_role;

insert into auth.users (id) values ('a0000000-0000-0000-0000-000000000001');
insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values
  ('https://fcm.googleapis.com/fcm/send/one', 'a0000000-0000-0000-0000-000000000001', repeat('B', 87), repeat('a', 22));

-- Only browsers' push services over https, or this machine for the tests.
select t.raises($$insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values ('http://intranet.example/x', 'a0000000-0000-0000-0000-000000000001', repeat('B', 87), repeat('a', 22))$$, '23514', 'plain http elsewhere is refused');
select t.raises($$insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values ('https://fcm.googleapis.com/x', 'a0000000-0000-0000-0000-000000000001', 'short', repeat('a', 22))$$, '23514', 'keys must look like keys');

-- Signed-in users and guests can't read or write it; the server works through the service role.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select t.raises($$select count(*) from public.push_subscriptions$$, '42501', 'even the owner of a row cannot read the table directly');
select t.raises($$insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values ('https://fcm.googleapis.com/fcm/send/two', 'a0000000-0000-0000-0000-000000000001', repeat('B', 87), repeat('a', 22))$$, '42501', 'nor add a device');
select t.raises($$delete from public.push_subscriptions$$, '42501', 'nor delete one');
rollback;
begin;
set local role anon;
select t.raises($$select count(*) from public.push_subscriptions$$, '42501', 'guests cannot read it');
rollback;
begin;
set local role service_role;
select t.eq((select count(*) from public.push_subscriptions), 1, 'the server reads it');
rollback;

-- Deleting a login removes its devices.
delete from auth.users where id = 'a0000000-0000-0000-0000-000000000001';
select t.eq((select count(*) from public.push_subscriptions), 0, 'devices go with the login');
select 'ALL DATABASE TESTS PASSED' as result;
