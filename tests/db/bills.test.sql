-- Seats and bills: orders join the guest's bill, friends join by invite, bills close when
-- settled, guest counts, and the report's guests and spend per guest. Any failure raises and
-- stops psql.
\set ON_ERROR_STOP on

create schema t;
create function t.eq(actual bigint, expected bigint, msg text) returns void language plpgsql as $$
begin if actual is distinct from expected then
  raise exception 'TEST FAILED: % (expected %, got %)', msg, expected, actual; end if; end $$;
create function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'TEST FAILED: %', msg; end if; end $$;
-- Runs a statement that must fail with the given SQLSTATE.
create function t.raises(stmt text, code text, msg text) returns void language plpgsql as $$
begin
  execute stmt;
  raise exception 'TEST FAILED: % (no error)', msg;
exception when others then
  if sqlstate like 'P0001' and sqlerrm like 'TEST FAILED%' then raise; end if;
  if sqlstate <> code then raise exception 'TEST FAILED: % (expected %, got %: %)', msg, code, sqlstate, sqlerrm; end if;
end $$;
grant usage on schema t to anon, authenticated, service_role;


-- ---- Setup (as the migration owner) ---------------------------------------------
insert into auth.users (id) values ('a0000000-0000-0000-0000-000000000001'), ('b0000000-0000-0000-0000-000000000001');
insert into public.accounts (id, name, plan_id) values
  ('a0000000-0000-0000-0000-00000000000a', 'A', (select id from public.plans where code = 'standard')),
  ('b0000000-0000-0000-0000-00000000000b', 'B', (select id from public.plans where code = 'basic'));
insert into public.memberships (account_id, user_id) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-000000000001');
insert into public.outlets (id, account_id, slug, name) values
  ('a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-00000000000a', 'outlet-a', 'A'),
  ('b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-00000000000b', 'outlet-b', 'B');
insert into public.menus (id, account_id, outlet_id, slug, title, kind) values
  ('a0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 'menu', 'Menu', 'standard'),
  ('a0000000-0000-0000-0000-0000000000c2', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 'feast', 'Feast', 'event'),
  ('b0000000-0000-0000-0000-0000000000c1', 'b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-0000000000b1', 'menu', 'Menu', 'standard');
insert into public.categories (id, account_id, menu_id, name) values
  ('a0000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000c1', 'Mains'),
  ('a0000000-0000-0000-0000-0000000000d2', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000c2', 'Feast'),
  ('b0000000-0000-0000-0000-0000000000d1', 'b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-0000000000c1', 'Mains');
insert into public.dishes (id, account_id, category_id, name, price, options) values
  ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d1', 'Dosa', 80, '[]'),
  ('a0000000-0000-0000-0000-0000000000e2', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d1', 'Biryani', null, '[{"label":"Half","price":180},{"label":"Full","price":320}]'),
  ('a0000000-0000-0000-0000-0000000000e3', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d1', 'Pickle', null, '[]'),
  ('a0000000-0000-0000-0000-0000000000e4', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d1', 'Vada', 40, '[]'),
  ('a0000000-0000-0000-0000-0000000000e5', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d2', 'Payasam', 90, '[]'),
  ('b0000000-0000-0000-0000-0000000000e1', 'b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-0000000000d1', 'Idli', 50, '[]');
select app.publish_menu_unchecked('a0000000-0000-0000-0000-0000000000c1', null);
select app.publish_menu_unchecked('a0000000-0000-0000-0000-0000000000c2', null);
select app.publish_menu_unchecked('b0000000-0000-0000-0000-0000000000c1', null);
insert into public.qr_links (id, account_id, outlet_id, menu_id, code, label, is_active) values
  ('a0000000-0000-0000-0000-0000000000f1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000c1', 'tablea1', 'Table 1', true),
  ('a0000000-0000-0000-0000-0000000000f2', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', null, 'tablea2', 'Table 2', false),
  ('b0000000-0000-0000-0000-0000000000f1', 'b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-0000000000b1', null, 'tableb1', 'Table 1', true);
insert into public.qr_links (id, account_id, outlet_id, menu_id, code, label, is_active, is_table) values
  ('a0000000-0000-0000-0000-0000000000f3', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000c1', 'tablea3', 'Table 3', true, true),
  ('a0000000-0000-0000-0000-0000000000f4', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', null, 'poster1', 'Entrance poster', true, false);
insert into public.discounts (account_id, kind, name, value_type, value, needs_phone, once_per_phone)
  values ('a0000000-0000-0000-0000-00000000000a', 'welcome', 'Welcome offer', 'percent', 10, true, true);

create function t.place(qr text, hash text, party uuid default null, guests integer default null, guest_name text default '') returns jsonb language sql as $$
  select public.place_order('outlet-a', 'menu', qr, '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]', guest_name, '', hash,
    p_party => party, p_guest_count => guests);
$$;
create table t.toks (name text primary key, data jsonb not null);
create function t.id(p_name text) returns uuid language sql stable as $$ select (data ->> 'order_id')::uuid from t.toks where name = p_name $$;
create function t.party(p_name text) returns uuid language sql stable as $$ select (data ->> 'party_token')::uuid from t.toks where name = p_name $$;
create function t.bill(p_name text) returns uuid language sql stable security definer as $$ select party_id from public.orders where id = t.id(p_name) $$;
grant select, insert on t.toks to service_role, anon, authenticated;
grant execute on all functions in schema t to anon, authenticated, service_role;
-- As a team member of A.
create function t.as_a() returns void language sql as $$
  select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', false);
$$;
grant execute on function t.as_a() to authenticated;


-- ---- Seats ---------------------------------------------------------------------------------------
update public.qr_links set seats = 4 where id = 'a0000000-0000-0000-0000-0000000000f1';
select t.raises($$update public.qr_links set seats = 0 where id = 'a0000000-0000-0000-0000-0000000000f1'$$, '23514', 'at least one seat');
select t.raises($$update public.qr_links set seats = 51 where id = 'a0000000-0000-0000-0000-0000000000f1'$$, '23514', 'at most 50 seats');

-- ---- Orders join a bill --------------------------------------------------------------------------
set role service_role;
insert into t.toks select 'o1', t.place('tablea1', 'hash-bills-0000001', null, 2, 'Anil Kumar');
select t.ok(t.party('o1') is not null, 'a new order starts a bill and gives the guest its token');
insert into t.toks select 'o2', t.place('tablea1', 'hash-bills-0000001', t.party('o1'));
select t.ok(t.party('o2') = t.party('o1') and t.bill('o2') = t.bill('o1'), 'the same phone''s next order joins the bill');
-- A friend opening the invite: whose bill and where.
select t.ok(public.party_invite('outlet-a', t.party('o1')) = '{"open": true, "host": "Anil", "table_label": "Table 1"}'::jsonb, 'the invite shows the host''s first name and table');
select t.ok(public.party_invite('outlet-b', t.party('o1')) is null, 'not through another restaurant''s address');
insert into t.toks select 'o3', t.place('tablea1', 'hash-bills-0000003', t.party('o1'), 5);
select t.ok(t.bill('o3') = t.bill('o1'), 'a friend''s order joins by the invite');
select t.ok((select guest_count from public.table_parties where id = t.bill('o1')) = 2, 'joining doesn''t change the guest count already given');
insert into t.toks select 'o4', t.place('tablea1', 'hash-bills-0000004', null, 3);
select t.ok(t.bill('o4') <> t.bill('o1'), 'another party at the same table gets its own bill');
insert into t.toks select 'o5', t.place('tablea1', 'hash-bills-0000005', gen_random_uuid(), 99);
select t.ok(t.bill('o5') not in (t.bill('o1'), t.bill('o4')) and (select guest_count from public.table_parties where id = t.bill('o5')) is null,
  'an unknown token starts a new bill; a guest count over 50 is ignored');
reset role;
update public.orders set status = 'accepted' where id in (t.id('o1'), t.id('o2'), t.id('o3'));  -- under the 5-waiting limit
set role service_role;
insert into t.toks select 'o6', t.place('tablea1', 'hash-bills-0000006', null, 0);
select t.ok((select guest_count from public.table_parties where id = t.bill('o6')) is null, 'a guest count of 0 is ignored');
-- The guest's page shows the bill.
select t.ok((select (s ->> 'party_orders')::int = 3 and (s ->> 'party_total')::numeric = 240 and (s ->> 'party_open')::boolean
  and (s ->> 'party_guests')::int = 2 and s ->> 'table_code' = 'tablea1' and (s ->> 'party_token')::uuid = t.party('o1')
  from (select public.order_status((select status_token from public.orders where id = t.id('o2'))) as s) x), 'the guest''s page shows the bill: 3 orders, 240, 2 guests');
reset role;
select t.ok(not exists (select 1 from public.orders where party_id is null), 'every order is on a bill');
-- Orders added directly (not by guests) get a bill of their own.
insert into public.orders (account_id, outlet_id, qr_link_id, number, table_label, total, client_hash)
  values ('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000f1', 99, 'Table 1', 10, 'hash-bills-direct01');
select t.ok((select party_id is not null from public.orders where number = 99), 'an order added directly gets its own bill');
delete from public.orders where number = 99;

-- ---- Staff: guest counts, and closing bills ---------------------------------------------------------
set role authenticated;
select t.as_a();
select t.eq((select count(*) from public.table_parties where id = t.bill('o1')), 1, 'the team sees its bills');
select t.raises($$select token from public.table_parties limit 1$$, '42501', 'but not the guests'' token');
update public.table_parties set guest_count = 3 where id = t.bill('o1');
select t.eq((select guest_count from public.table_parties where id = t.bill('o1')), 3, 'staff correct the guest count');
select t.raises(format('update public.table_parties set closed_at = now() where id = %L', t.bill('o1')), '42501', 'staff can''t close a bill by hand');
select t.raises(format('update public.table_parties set guest_count = 0 where id = %L', t.bill('o1')), '23514', 'nor set 0 guests');
update public.orders set status = 'accepted' where account_id = 'a0000000-0000-0000-0000-00000000000a';
update public.orders set status = 'cancelled' where id = t.id('o6');
-- Settling part of a bill keeps it open; settling the rest closes it.
select public.settle_table('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1', array[t.id('o1')]);
select t.ok((select closed_at is null from public.table_parties where id = t.bill('o1')), 'part of the bill settled: still open');
select public.settle_table('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1', array[t.id('o2'), t.id('o3')]);
select t.ok((select closed_at is not null from public.table_parties where id = t.bill('o1')), 'all of it settled: the bill closes');
select t.ok((select closed_at is null from public.table_parties where id = t.bill('o4')), 'the other party''s bill stays open');
select t.ok((select closed_at is null from public.table_parties where id = t.bill('o6')), 'cancelling an order doesn''t close its bill');
reset role;
set role service_role;
insert into t.toks select 'o7', t.place('tablea1', 'hash-bills-0000001', t.party('o1'), 2);
select t.ok(t.bill('o7') <> t.bill('o1') and t.party('o7') <> t.party('o1'), 'after paying, the next order starts a new bill');
select t.ok((public.party_invite('outlet-a', t.party('o1')) ->> 'open')::boolean = false, 'an old invite shows the bill closed');
reset role;

-- ---- Report: guests and spend per guest -----------------------------------------------------------
set role authenticated;
select t.as_a();
-- Table 1: bills o1 (3 guests, 240), o4 (3 guests, 80), o5 (no count, 80), o7 (2 guests, 80); o6 cancelled.
select t.ok((select orders = 6 and sales = 480 and bills = 4 and guests = 8 and per_guest = 50
  from public.table_report('a0000000-0000-0000-0000-00000000000a', 30) where label = 'Table 1'), 'Table 1: 6 orders, 480, 4 bills, 8 guests, 50 per guest');
reset role;

-- ---- Another restaurant sees nothing; deleting an account removes its bills -------------------------
set role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', false);
select t.eq((select count(*) from public.table_parties), 0, 'another restaurant sees no bills');
update public.table_parties set guest_count = 1 where id = t.bill('o4');
reset role;
select t.ok((select guest_count = 3 from public.table_parties where id = t.bill('o4')), 'another restaurant''s update changes nothing');
set role anon;
select t.raises($$select public.party_invite('outlet-a', '00000000-0000-0000-0000-000000000000')$$, '42501', 'guests can''t call the invite directly');
select t.raises($$select public.place_order('outlet-a', 'menu', 'tablea1', '[]', '', '', 'hash-bills-anon00001')$$, '42501', 'nor place orders directly');
reset role;
delete from public.accounts where id = 'a0000000-0000-0000-0000-00000000000a';
select t.eq((select count(*) from public.table_parties where account_id = 'a0000000-0000-0000-0000-00000000000a'), 0, 'deleting the account removes its bills');

select 'ALL DATABASE TESTS PASSED' as result;
