-- Ordering from the table. Any failure raises and stops psql.
-- Account A is on Standard (ordering on), account B on Basic (ordering off).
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
grant execute on all functions in schema t to anon, authenticated, service_role;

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

-- A draft edit after publishing must not change what guests pay.
update public.dishes set price = 999 where id = 'a0000000-0000-0000-0000-0000000000e1';

-- ---- Guest features --------------------------------------------------------------
select t.ok((select ordering from public.outlet_features('outlet-a')), 'A offers ordering');
select t.ok((select not ordering from public.outlet_features('outlet-b')), 'B (Basic) does not');
select t.ok(not exists (select 1 from public.outlets where slug = 'order'), 'no venue is called order');
select t.raises($$insert into public.outlets (account_id, slug, name) values ('a0000000-0000-0000-0000-00000000000a', 'order', 'X')$$, '23514', 'order is a reserved web address');

-- ---- Placing orders (the website server uses the secret key) -----------------------
create function t.place(items jsonb, code text default 'tablea1', menu text default 'menu', outlet text default 'outlet-a', hash text default 'guest-hash-0000000001')
returns jsonb language sql as $$
  select public.place_order(outlet, menu, code, items, ' Asha ', ' less spicy ', hash);
$$;
grant execute on function t.place(jsonb, text, text, text, text) to service_role;
set role service_role;

select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":2},{"dish_id":"a0000000-0000-0000-0000-0000000000e2","option":"Full","quantity":1}]') as first \gset
select t.eq((:'first'::jsonb ->> 'number')::bigint, 1, 'first order of the day is number 1');
select t.ok((select total = 480 and table_label = 'Table 1' and guest_name = 'Asha' and note = 'less spicy' and status = 'new'
             from public.orders where id = (:'first'::jsonb ->> 'order_id')::uuid), 'published prices (80 x 2 + Full 320), table label, trimmed name and note');
select t.ok((select string_agg(name || ':' || option_label || ':' || unit_price || 'x' || quantity, ',' order by position)
             from public.order_items where order_id = (:'first'::jsonb ->> 'order_id')::uuid) = 'Dosa::80.00x2,Biryani:Full:320.00x1', 'lines copy name, size and price');
select t.eq((t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e4","quantity":1}]', hash => 'guest-hash-0000000002') ->> 'number')::bigint, 2, 'numbers count up');

select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e2","quantity":1}]')$$, 'GR002', 'a dish with sizes needs a size');
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e2","option":"Large","quantity":1}]')$$, 'GR002', 'an unknown size is refused');
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e3","quantity":1}]')$$, 'GR002', 'a dish without a price cannot be ordered');
select t.raises($$select t.place('[{"dish_id":"b0000000-0000-0000-0000-0000000000e1","quantity":1}]')$$, 'GR002', 'another restaurant''s dish is not on this menu');
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":0}]')$$, '22023', 'quantity 0 is refused');
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":21}]')$$, '22023', 'quantity over 20 is refused');
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":"2; drop"}]')$$, '22023', 'a non-number quantity is refused');
select t.raises($$select t.place('[]')$$, '22023', 'an empty order is refused');
select t.raises($$select t.place((select jsonb_agg(jsonb_build_object('dish_id', 'a0000000-0000-0000-0000-0000000000e1', 'quantity', 1)) from generate_series(1, 31)))$$, '22023', 'more than 30 lines are refused');
select t.raises($$select t.place((select jsonb_agg(jsonb_build_object('dish_id', 'a0000000-0000-0000-0000-0000000000e1', 'quantity', 20)) from generate_series(1, 4)))$$, '22023', 'more than 60 dishes are refused');
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]', code => '')$$, 'GR001', 'an order needs a table code');
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]', code => 'tablea2')$$, 'GR001', 'an inactive code cannot order');
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]', code => 'tableb1')$$, 'GR001', 'another venue''s code cannot order');
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e5","quantity":1}]', menu => 'feast')$$, 'P0002', 'event menus do not take orders');
select t.raises($$select t.place('[{"dish_id":"b0000000-0000-0000-0000-0000000000e1","quantity":1}]', code => 'tableb1', outlet => 'outlet-b')$$, '42501', 'Basic plan cannot order');
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]', outlet => 'nowhere')$$, 'P0002', 'unknown venue');

reset role;
insert into public.sold_out (dish_id, account_id) values ('a0000000-0000-0000-0000-0000000000e4', 'a0000000-0000-0000-0000-00000000000a');
update public.dishes set deleted_at = now() where id = 'a0000000-0000-0000-0000-0000000000e1';
set role service_role;
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e4","quantity":1}]')$$, 'GR002', 'a sold-out dish is refused');
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]')$$, 'GR002', 'a dish removed since publishing is refused');

-- Rate limits: 5 orders from one guest in 10 minutes; 5 waiting orders at one table.
select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e2","option":"Half","quantity":1}]', hash => 'guest-hash-000000000' || n) from generate_series(5, 7) n;
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e2","option":"Half","quantity":1}]', hash => 'guest-hash-0000000004')$$, '54000', 'five waiting orders at a table stop more');
reset role;
update public.orders set status = 'served';
set role service_role;
select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e2","option":"Half","quantity":1}]', hash => 'guest-hash-0000000003') from generate_series(1, 5);
reset role;
update public.orders set status = 'served'; -- so only the per-guest limit applies
set role service_role;
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e2","option":"Half","quantity":1}]', hash => 'guest-hash-0000000003')$$, '54000', 'five orders in 10 minutes from one guest stop more');
reset role;

-- A paused venue takes no orders.
update public.outlets set ordering_paused = true where slug = 'outlet-a';
select t.ok((select not ordering from public.outlet_features('outlet-a')), 'paused venue does not offer ordering');
select t.ok((select ordering_paused from public.outlet_features('outlet-a')), 'guests are told the venue has paused ordering');
update public.outlets set ordering_paused = true where slug = 'outlet-b';
select t.ok((select not ordering_paused from public.outlet_features('outlet-b')), 'a plan without ordering never shows the paused notice');
update public.outlets set ordering_paused = false where slug = 'outlet-b';
set role service_role;
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e2","option":"Half","quantity":1}]', hash => 'guest-hash-0000000009')$$, '42501', 'paused venue refuses orders');
reset role;
update public.outlets set ordering_paused = false where slug = 'outlet-a';

-- An offline (cancelled) account takes no orders.
update public.accounts set status = 'cancelled' where id = 'a0000000-0000-0000-0000-00000000000a';
set role service_role;
select t.raises($$select t.place('[{"dish_id":"a0000000-0000-0000-0000-0000000000e2","option":"Half","quantity":1}]', hash => 'guest-hash-0000000010')$$, '42501', 'offline account refuses orders');
reset role;
update public.outlets set ordering_paused = true where slug = 'outlet-a';
select t.ok((select not ordering and not ordering_paused from public.outlet_features('outlet-a')), 'an offline account shows no paused notice');
update public.outlets set ordering_paused = false where slug = 'outlet-a';
update public.accounts set status = 'active' where id = 'a0000000-0000-0000-0000-00000000000a';

-- ---- Guests: only the order status link, nothing else ------------------------------
set role anon;
select t.ok((select public.order_status((:'first'::jsonb ->> 'status_token')::uuid) ->> 'status') = 'served', 'the status link shows the order');
select t.eq((select jsonb_array_length(public.order_status((:'first'::jsonb ->> 'status_token')::uuid) -> 'items'))::bigint, 2, 'with its lines');
select t.ok(public.order_status(gen_random_uuid()) is null, 'an unknown link shows nothing');
select t.raises($$select count(*) from public.orders$$, '42501', 'guests cannot list orders');
select t.raises($$select public.place_order('outlet-a', 'menu', 'tablea1', '[]', '', '', 'guest-hash-0000000099')$$, '42501', 'guests cannot call place_order directly');
reset role;

-- ---- The team sees its own orders and changes only the status -----------------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', true);
select t.eq((select count(*) from public.orders), 0, 'B sees none of A''s orders');
select t.eq((select count(*) from public.order_items), 0, 'nor their lines');
update public.orders set status = 'cancelled';
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select t.eq((select count(*) from public.orders where status = 'cancelled'), 0, 'B''s update touched nothing');
select t.eq((select count(*) from public.orders), 10, 'A sees its 10 orders');
update public.orders set status = 'accepted' where id = (:'first'::jsonb ->> 'order_id')::uuid;
select t.ok((select status = 'accepted' and updated_at >= created_at from public.orders where id = (:'first'::jsonb ->> 'order_id')::uuid), 'A changes the status');
select t.raises($$update public.orders set total = 1$$, '42501', 'A cannot change the total');
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select t.raises($$update public.orders set status = 'eaten'$$, '23514', 'only known statuses');
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select t.raises($$insert into public.orders (account_id, outlet_id, number, total, client_hash) values ('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 99, 0, 'xxxxxxxxxxxxxxxxxxxx')$$, '42501', 'the team cannot invent orders');
select t.raises($$delete from public.orders$$, '42501', 'nor delete them');
rollback;

select 'ALL DATABASE TESTS PASSED' as result;
