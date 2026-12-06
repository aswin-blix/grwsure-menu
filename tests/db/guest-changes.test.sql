-- Guests change or cancel their own order until the restaurant accepts it, and every order
-- has a lasting reference. Any failure raises and stops psql.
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


-- ---- Plans as seeded -----------------------------------------------------------
select t.ok((select allows_ordering from public.plans where code = 'standard'), 'standard includes ordering');
select t.ok((select allows_ordering from public.plans where code = 'premium'), 'premium includes ordering');
select t.ok((select not allows_ordering from public.plans where code = 'basic'), 'basic has no ordering');
select t.ok((select excluded ? 'Ordering from the table' from public.plans where code = 'basic'), 'basic lists ordering as excluded');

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


create function t.place(items jsonb, hash text default 'guest-hash-0000000001') returns jsonb language sql as $$
  select public.place_order('outlet-a', 'menu', 'tablea1', items, 'Asha', 'less spicy', hash);
$$;
grant execute on function t.place(jsonb, text) to service_role;
-- Placed orders by name, for checks inside quoted SQL (where psql variables aren't filled in).
create table t.toks (name text primary key, data jsonb not null);
grant select, insert on t.toks to service_role, anon, authenticated;
create function t.tok(p_name text) returns jsonb language sql stable as $$ select data from t.toks where name = p_name $$;
create function t.change(token jsonb, items jsonb) returns jsonb language sql as $$
  select public.guest_change_order((token ->> 'status_token')::uuid, items, ' Asha K ', ' no onion ');
$$;
grant execute on function t.change(jsonb, jsonb) to service_role;
grant execute on all functions in schema t to anon, authenticated, service_role;
set role service_role;

-- ---- References ---------------------------------------------------------------------
select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":2}]') as first \gset
select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e4","quantity":1}]', 'guest-hash-0000000002') as second \gset
insert into t.toks values ('first', :'first'), ('second', :'second');
select t.ok((:'first'::jsonb ->> 'reference') ~ '^GR-[A-Z2-9]{6}$', 'placing returns a reference like GR-7K3M9Q');
select t.ok((:'first'::jsonb ->> 'reference') <> (:'second'::jsonb ->> 'reference'), 'each order has its own');
select t.ok((select reference from public.orders where id = (:'first'::jsonb ->> 'order_id')::uuid) = :'first'::jsonb ->> 'reference', 'stored on the order');
select t.ok((public.order_status((:'first'::jsonb ->> 'status_token')::uuid) ->> 'reference') = :'first'::jsonb ->> 'reference', 'the guest sees it');
select t.ok((public.order_status((:'first'::jsonb ->> 'status_token')::uuid) -> 'items' -> 0 ->> 'dish_id') = 'a0000000-0000-0000-0000-0000000000e1', 'lines carry the dish, to reopen as a basket');
select t.ok((public.order_status((:'first'::jsonb ->> 'status_token')::uuid) ->> 'can_change')::boolean, 'a new order can be changed');
reset role;
select t.raises($$insert into public.orders (account_id, outlet_id, number, total, client_hash, reference) values ('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 99, 0, 'xxxxxxxxxxxxxxxxxxxx', (select reference from public.orders limit 1))$$, '23505', 'references never repeat');
set role service_role;

-- ---- Changing ------------------------------------------------------------------------
select t.change(:'first', '[{"dish_id":"a0000000-0000-0000-0000-0000000000e2","option":"Half","quantity":2},{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]') as changed \gset
select t.ok((select total = 440 and guest_name = 'Asha K' and note = 'no onion' and guest_changes = 1 and guest_changed_at is not null and status = 'new'
             from public.orders where id = (:'first'::jsonb ->> 'order_id')::uuid), 'new lines priced from the published menu (Half 180 x 2 + 80), name and note replaced');
select t.ok((select string_agg(name || ':' || option_label || ':' || unit_price || 'x' || quantity, ',' order by position)
             from public.order_items where order_id = (:'first'::jsonb ->> 'order_id')::uuid) = 'Biryani:Half:180.00x2,Dosa::80.00x1', 'old lines replaced');
select t.ok((:'changed'::jsonb ->> 'guest_changed_at') is not null and (:'changed'::jsonb ->> 'total')::numeric = 440, 'returns the changed order');
select t.ok((select number from public.orders where id = (:'first'::jsonb ->> 'order_id')::uuid) = 1, 'keeps its number and reference');
select t.raises($$select t.change(t.tok('first'), '[]')$$, '22023', 'an empty change is refused (cancel instead)');
select t.raises($$select t.change(t.tok('first'), '[{"dish_id":"b0000000-0000-0000-0000-0000000000e1","quantity":1}]')$$, 'GR002', 'another restaurant''s dish is refused');
reset role;
insert into public.sold_out (dish_id, account_id) values ('a0000000-0000-0000-0000-0000000000e4', 'a0000000-0000-0000-0000-00000000000a');
set role service_role;
select t.raises($$select t.change(t.tok('first'), '[{"dish_id":"a0000000-0000-0000-0000-0000000000e4","quantity":1}]')$$, 'GR002', 'a sold-out dish is refused');
select t.ok((select total = 440 from public.orders where id = (:'first'::jsonb ->> 'order_id')::uuid), 'a refused change leaves the order as it was');
select t.raises($$select public.guest_change_order(gen_random_uuid(), '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]', '', '')$$, 'P0002', 'an unknown link is refused');
-- While paused, changes wait; cancelling still works.
reset role;
update public.outlets set ordering_paused = true where id = 'a0000000-0000-0000-0000-0000000000a1';
set role service_role;
select t.raises($$select t.change(t.tok('first'), '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]')$$, '42501', 'no changes while orders are paused');
select t.ok(not (public.order_status((:'first'::jsonb ->> 'status_token')::uuid) ->> 'can_change')::boolean, 'the page offers no change then');
reset role;
update public.outlets set ordering_paused = false where id = 'a0000000-0000-0000-0000-0000000000a1';
update public.orders set guest_changes = 10 where id = (:'first'::jsonb ->> 'order_id')::uuid;
set role service_role;
select t.raises($$select t.change(t.tok('first'), '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]')$$, '54000', 'at most 10 changes per order');
reset role;
update public.orders set guest_changes = 1 where id = (:'first'::jsonb ->> 'order_id')::uuid;

-- ---- After the restaurant accepts, only the staff change it ---------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
update public.orders set status = 'accepted' where id = (:'second'::jsonb ->> 'order_id')::uuid;
commit;
set role service_role;
select t.raises($$select t.change(t.tok('second'), '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]')$$, 'GR003', 'an accepted order can''t be changed by the guest');
select t.raises($$select public.guest_cancel_order((t.tok('second') ->> 'status_token')::uuid)$$, 'GR003', 'nor cancelled');
select t.ok(not (public.order_status((:'second'::jsonb ->> 'status_token')::uuid) ->> 'can_cancel')::boolean, 'the page offers neither');

-- ---- Cancelling ------------------------------------------------------------------------
select public.guest_cancel_order((:'first'::jsonb ->> 'status_token')::uuid) as cancelled \gset
select t.ok((:'cancelled'::jsonb ->> 'status') = 'cancelled' and (:'cancelled'::jsonb ->> 'cancelled_by') = 'guest', 'the guest cancels a new order');
select t.ok((public.guest_cancel_order((:'first'::jsonb ->> 'status_token')::uuid) ->> 'status') = 'cancelled', 'cancelling twice is harmless');
select t.raises($$select t.change(t.tok('first'), '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]')$$, 'GR003', 'a cancelled order can''t be changed');
reset role;

-- The restaurant's own cancel is recorded as theirs; restoring clears it.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
update public.orders set status = 'cancelled' where id = (:'second'::jsonb ->> 'order_id')::uuid;
select t.ok((select cancelled_by = 'restaurant' from public.orders where id = (:'second'::jsonb ->> 'order_id')::uuid), 'staff cancels are marked as the restaurant''s');
update public.orders set status = 'new' where id = (:'second'::jsonb ->> 'order_id')::uuid;
select t.ok((select cancelled_by is null from public.orders where id = (:'second'::jsonb ->> 'order_id')::uuid), 'restoring clears who cancelled');
select t.raises($$update public.orders set cancelled_by = 'guest'$$, '42501', 'staff can''t mark a cancel as the guest''s');
select t.raises($$update public.orders set reference = 'GR-AAAAAA'$$, '42501', 'nor change a reference');
commit;

-- Guests and signed-in users can't call the guest actions directly; only the website server.
set role anon;
select t.raises($$select public.guest_cancel_order((t.tok('second') ->> 'status_token')::uuid)$$, '42501', 'guests go through the website');
reset role;
set role authenticated;
select t.raises($$select public.guest_change_order(gen_random_uuid(), '[]', '', '')$$, '42501', 'so do signed-in users');
reset role;

select 'ALL DATABASE TESTS PASSED' as result;
