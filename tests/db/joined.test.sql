-- Joining tables: rules, settling a group as one, separating by itself once paid, and
-- isolation. Any failure raises and stops psql.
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

insert into public.qr_links (id, account_id, outlet_id, menu_id, code, label, is_active) values
  ('a0000000-0000-0000-0000-0000000000f5', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000c1', 'tablea4', 'Table 4', true),
  ('a0000000-0000-0000-0000-0000000000f6', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000c1', 'tablea5', 'Table 5', true);
create function t.lead(p_id uuid) returns uuid language sql stable security definer as $$ select joined_to from public.qr_links where id = p_id $$;
grant execute on function t.lead(uuid) to authenticated, service_role;

-- ---- Joining ---------------------------------------------------------------------
set role authenticated;
select t.as_a();
select t.eq(public.join_tables('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1',
  array['a0000000-0000-0000-0000-0000000000f3', 'a0000000-0000-0000-0000-0000000000f5']::uuid[]), 3, 'Table 1, 3 and 4 make one group of three');
select t.ok(t.lead('a0000000-0000-0000-0000-0000000000f3') = 'a0000000-0000-0000-0000-0000000000f1', 'Table 3 points at the lead');
select t.ok(t.lead('a0000000-0000-0000-0000-0000000000f1') is null, 'the lead points nowhere');
select t.raises($$update public.qr_links set joined_to = 'a0000000-0000-0000-0000-0000000000f5' where id = 'a0000000-0000-0000-0000-0000000000f6'$$, '23514', 'no chains: join to the group''s first table');
select t.raises($$update public.qr_links set joined_to = id where id = 'a0000000-0000-0000-0000-0000000000f6'$$, '23514', 'not to itself');
select t.raises($$update public.qr_links set joined_to = 'a0000000-0000-0000-0000-0000000000f6' where id = 'a0000000-0000-0000-0000-0000000000f1'$$, '23514', 'a lead must separate first');
select t.raises($$select public.join_tables('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f6', array['a0000000-0000-0000-0000-0000000000f4']::uuid[])$$, '42501', 'a poster is not a table');
select t.raises($$select public.join_tables('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f6', array['a0000000-0000-0000-0000-0000000000f2']::uuid[])$$, '42501', 'a switched-off code is not joined');
select t.raises($$select public.join_tables('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f6', array['b0000000-0000-0000-0000-0000000000f1']::uuid[])$$, '42501', 'not another restaurant''s table');
select t.raises($$select public.join_tables('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f6', array['a0000000-0000-0000-0000-0000000000f6']::uuid[])$$, '23514', 'nothing ticked but itself');
reset role;

-- ---- Settling the group as one, then it separates by itself ---------------------------
set role service_role;
insert into t.toks select 'o1', t.place('tablea1', '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]', 'hash-join-00000001');
insert into t.toks select 'o3', t.place('tablea3', '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":2}]', 'hash-join-00000003');
insert into t.toks select 'o4', t.place('tablea4', '[{"dish_id":"a0000000-0000-0000-0000-0000000000e4","quantity":1}]', 'hash-join-00000004');
reset role;
update public.orders set status = 'accepted' where id in (t.id('o1'), t.id('o3'), t.id('o4'));
set role authenticated;
select t.as_a();
-- Part of the group pays (an order of a member table, named from the lead).
select t.eq((public.settle_table('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1', array[t.id('o3')]) ->> 'total')::numeric::bigint, 160, 'one order of the group settled from the lead');
select t.ok(t.lead('a0000000-0000-0000-0000-0000000000f3') = 'a0000000-0000-0000-0000-0000000000f1', 'still joined while orders are open');
-- The rest, named from a member table: the whole group.
select t.eq((public.settle_table('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f5') ->> 'orders')::bigint, 2, 'the rest of the group settled together');
select t.ok(t.lead('a0000000-0000-0000-0000-0000000000f3') is null and t.lead('a0000000-0000-0000-0000-0000000000f5') is null, 'paid: the tables separate by themselves');
select t.eq((select count(*) from public.orders where settled_at is null), 0, 'nothing left open');
reset role;

-- ---- Separating by hand; groups merging; switching a table off ------------------------------
set role authenticated;
select t.as_a();
select public.join_tables('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1', array['a0000000-0000-0000-0000-0000000000f3']::uuid[]);
select t.eq(public.separate_tables('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f3'), 1, 'staff separate a group from any of its tables');
select t.ok(t.lead('a0000000-0000-0000-0000-0000000000f3') is null, 'separated');
select public.join_tables('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1', array['a0000000-0000-0000-0000-0000000000f3']::uuid[]);
select t.eq(public.join_tables('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f5', array['a0000000-0000-0000-0000-0000000000f1']::uuid[]), 3, 'joining a group''s lead brings its tables along');
select t.ok(t.lead('a0000000-0000-0000-0000-0000000000f3') = 'a0000000-0000-0000-0000-0000000000f5' and t.lead('a0000000-0000-0000-0000-0000000000f1') = 'a0000000-0000-0000-0000-0000000000f5', 'one level: all point at the new lead');
update public.qr_links set is_active = false where id = 'a0000000-0000-0000-0000-0000000000f3';
select t.ok(t.lead('a0000000-0000-0000-0000-0000000000f3') is null, 'a switched-off table leaves its group');
update public.qr_links set is_table = false where id = 'a0000000-0000-0000-0000-0000000000f5';
select t.ok(t.lead('a0000000-0000-0000-0000-0000000000f1') is null, 'a lead marked "not a table": its group separates');
update public.qr_links set is_table = true, is_active = true where id in ('a0000000-0000-0000-0000-0000000000f3', 'a0000000-0000-0000-0000-0000000000f5');
reset role;

-- ---- Other restaurants and guests ---------------------------------------------------------
set role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', false);
select t.raises($$select public.join_tables('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1', array['a0000000-0000-0000-0000-0000000000f3']::uuid[])$$, '42501', 'B cannot join A''s tables');
select t.raises($$select public.join_tables('b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-0000000000f1', array['a0000000-0000-0000-0000-0000000000f3']::uuid[])$$, '42501', 'nor pull A''s table into B');
select t.raises($$select public.separate_tables('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1')$$, '42501', 'nor separate A''s tables');
reset role;
set role anon;
select t.raises($$select public.join_tables('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000f1', array['a0000000-0000-0000-0000-0000000000f3']::uuid[])$$, '42501', 'guests cannot join tables');
reset role;

select 'ALL DATABASE TESTS PASSED' as result;
