-- Tables: settling a table's bill, moving an order to another table, and the report by
-- table. Any failure raises and stops psql.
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

create function t.place(qr text, items jsonb, hash text, phone text default null) returns jsonb language sql as $$
  select public.place_order('outlet-a', 'menu', qr, items, '', '', hash, phone);
$$;
create table t.toks (name text primary key, data jsonb not null);
create function t.id(p_name text) returns uuid language sql stable as $$ select (data ->> 'order_id')::uuid from t.toks where name = p_name $$;
grant select, insert on t.toks to service_role, anon, authenticated;
grant execute on all functions in schema t to anon, authenticated, service_role;
-- As a team member of A.
create function t.as_a() returns void language sql as $$
  select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', false);
$$;
grant execute on function t.as_a() to authenticated;

select t.ok((select bool_and(is_table) from public.qr_links where code in ('tablea1', 'tablea2', 'tableb1')), 'existing codes count as tables');

set role service_role;
insert into t.toks select 'o1', t.place('tablea1', '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":2}]', 'hash-table-00000001');
insert into t.toks select 'o2', t.place('tablea1', '[{"dish_id":"a0000000-0000-0000-0000-0000000000e4","quantity":1}]', 'hash-table-00000002');
insert into t.toks select 'o3', t.place('tablea3', '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]', 'hash-table-00000003', '+919876500001');
reset role;

-- ---- Settling a table's bill ---------------------------------------------------------------
set role authenticated;
select t.as_a();
select t.raises($$select public.settle_table('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1')$$, '42501', 'not while an order is still new');
update public.orders set status = 'accepted' where id in (t.id('o1'), t.id('o2'));
update public.orders set status = 'cancelled' where id = t.id('o2');
select public.settle_table('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1') as settled \gset
select t.ok((:'settled'::jsonb ->> 'orders')::int = 1 and (:'settled'::jsonb ->> 'total')::numeric = 160, 'settles the open bill: 1 order, 160 (the cancelled one left out)');
select t.ok((select status = 'served' and settled_at between now() - interval '1 minute' and now() from public.orders where id = t.id('o1')), 'an order being prepared is marked served, with the settling time');
select t.ok((select settled_at is null from public.orders where id = t.id('o2')), 'a cancelled order is not part of the bill');
select t.raises($$select public.settle_table('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1')$$, '42501', 'a settled table has no open bill');
-- A discount waiting for staff blocks the bill until it is confirmed or removed.
update public.orders set status = 'accepted' where id = t.id('o3');
select t.raises($$select public.settle_table('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f3')$$, '42501', 'not while a discount waits to be confirmed');
update public.orders set discount_status = 'applied' where id = t.id('o3');
select t.ok((public.settle_table('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f3') ->> 'total')::numeric = 72, 'then it settles at the discounted 72');
-- Staff can't backdate a settlement.
update public.orders set settled_at = null where id = t.id('o1');
update public.orders set settled_at = '2020-01-01' where id = t.id('o1');
select t.ok((select settled_at > now() - interval '1 minute' from public.orders where id = t.id('o1')), 'the database stamps the time');

-- ---- Moving an order to another table -------------------------------------------------------
update public.orders set qr_link_id = 'a0000000-0000-0000-0000-0000000000f3' where id = t.id('o1');
select t.ok((select table_label = 'Table 3' and table_moved_from = 'Table 1' from public.orders where id = t.id('o1')), 'the label follows; where it came from is kept');
update public.orders set qr_link_id = 'a0000000-0000-0000-0000-0000000000f2' where id = t.id('o1');
select t.ok((select table_label = 'Table 2' and table_moved_from = 'Table 1' from public.orders where id = t.id('o1')), 'moving again keeps the first table');
update public.orders set qr_link_id = 'a0000000-0000-0000-0000-0000000000f1' where id = t.id('o1');
select t.ok((select table_label = 'Table 1' and table_moved_from = '' from public.orders where id = t.id('o1')), 'moved back: no longer marked as moved');
select t.raises($$update public.orders set qr_link_id = 'b0000000-0000-0000-0000-0000000000f1' where id = t.id('o1')$$, '42501', 'not to another restaurant''s table');
select t.raises($$update public.orders set qr_link_id = null where id = t.id('o1')$$, '42501', 'not to no table');
select t.raises($$update public.orders set table_label = 'Table 99' where id = t.id('o1')$$, '42501', 'staff can''t write a label by hand');
select t.raises($$update public.orders set table_moved_from = 'x' where id = t.id('o1')$$, '42501', 'nor where it came from');

-- ---- The report by table -------------------------------------------------------------------
select t.ok((select orders = 1 and sales = 160 from public.table_report('a0000000-0000-0000-0000-00000000000a', 30) where label = 'Table 1'), 'Table 1: one order, 160 (the cancelled one left out)');
select t.ok((select orders = 1 and sales = 72 and average = 72 from public.table_report('a0000000-0000-0000-0000-00000000000a', 30) where label = 'Table 3'), 'Table 3: sales after the discount');
reset role;
update public.orders set created_at = now() - interval '40 days' where id = t.id('o3');
set role authenticated;
select t.as_a();
select t.eq((select count(*) from public.table_report('a0000000-0000-0000-0000-00000000000a', 30) where label = 'Table 3'), 0, 'older orders fall outside the period');
select t.eq((select count(*) from public.table_report('a0000000-0000-0000-0000-00000000000a', 90) where label = 'Table 3'), 1, 'and come back in a longer one');
reset role;
delete from public.qr_links where id = 'a0000000-0000-0000-0000-0000000000f3';
set role authenticated;
select t.as_a();
select t.ok((select qr_link_id is null and orders = 1 from public.table_report('a0000000-0000-0000-0000-00000000000a', 90) where label = 'Table 3'), 'a deleted code''s orders stay, under the label they had');
reset role;

-- ---- Two parties at one table pay separately -------------------------------------------------
set role service_role;
insert into t.toks select 'o6', t.place('tablea1', '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]', 'hash-table-00000006');
insert into t.toks select 'o7', t.place('tablea1', '[{"dish_id":"a0000000-0000-0000-0000-0000000000e4","quantity":1}]', 'hash-table-00000007');
reset role;
set role authenticated;
select t.as_a();
update public.orders set status = 'accepted' where id = t.id('o6');
select t.raises($$select public.settle_table('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1', '{}')$$, '42501', 'nothing ticked: refused');
select t.raises(format('select public.settle_table(%L, %L, %L)', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1', array[t.id('o7')]), '42501', 'the other party''s order is still new');
select t.ok((public.settle_table('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1', array[t.id('o6')]) ->> 'total')::numeric = 80, 'one party pays 80, though the other''s order is still new');
select t.ok((select settled_at is not null and status = 'served' from public.orders where id = t.id('o6')) and (select settled_at is null and status = 'new' from public.orders where id = t.id('o7')), 'only the ticked order is settled; the table stays open');
select t.raises(format('select public.settle_table(%L, %L, %L)', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f3', array[t.id('o7')]), '42501', 'an order of another table is not settled from this one');
update public.orders set status = 'accepted' where id = t.id('o7');
select t.ok((public.settle_table('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1') ->> 'total')::numeric = 40, 'then the rest of the table: 40');
reset role;

-- Another restaurant sees and settles nothing here.
set role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', false);
select t.eq((select count(*) from public.table_report('a0000000-0000-0000-0000-00000000000a', 90)), 0, 'another restaurant''s report is empty');
select t.raises($$select public.settle_table('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1')$$, '42501', 'nor can it settle these tables');
reset role;

select 'ALL DATABASE TESTS PASSED' as result;
