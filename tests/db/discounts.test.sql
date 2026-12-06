-- Guest discounts: the welcome offer for a mobile number, coupon codes, one discount per
-- order, staff confirming at the counter, and the plan switch. Any failure raises and stops psql.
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

-- ---- Offers (as the owner) ---------------------------------------------------------------
create table t.today as select (now() at time zone 'Asia/Kolkata')::date as d;
insert into public.discounts (account_id, kind, name, code, value_type, value, max_discount, min_order, starts_on, ends_on, needs_phone, once_per_phone, max_uses) values
  ('a0000000-0000-0000-0000-00000000000a', 'welcome', 'Welcome offer', null, 'percent', 10, 50, 100, null, null, true, true, null),
  ('a0000000-0000-0000-0000-00000000000a', 'coupon', 'Diwali special', 'DIWALI20', 'percent', 20, 100, 0, null, (select d + 30 from t.today), false, false, null),
  ('a0000000-0000-0000-0000-00000000000a', 'coupon', 'Flat 30', 'FLAT30', 'amount', 30, null, 0, null, null, false, false, null),
  ('a0000000-0000-0000-0000-00000000000a', 'coupon', 'One each', 'ONEPER', 'amount', 10, null, 0, null, null, true, true, 2),
  ('a0000000-0000-0000-0000-00000000000a', 'coupon', 'Last year', 'OLD', 'percent', 5, null, 0, null, (select d - 1 from t.today), false, false, null),
  ('a0000000-0000-0000-0000-00000000000a', 'coupon', 'Next month', 'SOON', 'percent', 5, null, 0, (select d + 5 from t.today), null, false, false, null),
  ('a0000000-0000-0000-0000-00000000000a', 'coupon', 'Switched off', 'OFF', 'percent', 50, null, 0, null, null, false, false, null);
update public.discounts set is_active = false where code = 'OFF';

create function t.order(items jsonb, phone text default null, coupon text default null, consent text default null, hash text default 'guest-hash-0000000001') returns jsonb language sql as $$
  select public.place_order('outlet-a', 'menu', 'tablea1', items, 'Asha', '', hash, phone, coupon, consent);
$$;
create function t.row(placed jsonb) returns public.orders language sql stable as $$
  select * from public.orders where id = (placed ->> 'order_id')::uuid;
$$;
create table t.toks (name text primary key, data jsonb not null);
create function t.tok(p_name text) returns jsonb language sql stable as $$ select data from t.toks where name = p_name $$;
grant select, insert on t.toks to service_role, anon, authenticated;
grant select on t.today to service_role, anon, authenticated;
create function t.change(token jsonb, items jsonb) returns jsonb language sql as $$
  select public.guest_change_order((token ->> 'status_token')::uuid, items, 'Asha', '');
$$;
grant execute on function t.change(jsonb, jsonb) to service_role;
grant execute on all functions in schema t to anon, authenticated, service_role;
-- Orders from a table are limited per browser and per table, so most use their own browser hash
-- and the waiting ones are cleared as we go.
create function t.clear() returns void language sql security definer as $$
  update public.orders set status = 'served' where status = 'new' and id not in (select (data ->> 'order_id')::uuid from t.toks where name like 'keep%');
$$;
grant execute on function t.clear() to service_role;
\set dosa2 '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":2}]'
\set vada '[{"dish_id":"a0000000-0000-0000-0000-0000000000e4","quantity":1}]'
\set full2 '[{"dish_id":"a0000000-0000-0000-0000-0000000000e2","option":"Full","quantity":2}]'
set role service_role;

-- ---- What the order sheet is told -------------------------------------------------------------
select t.ok((public.order_offers('outlet-a') -> 'welcome' ->> 'name') = 'Welcome offer', 'the welcome offer is offered');
select t.ok((public.order_offers('outlet-a') -> 'welcome' ->> 'value')::numeric = 10 and (public.order_offers('outlet-a') -> 'welcome' ->> 'min_order')::numeric = 100, 'with its terms');
select t.ok((public.order_offers('outlet-a') ->> 'coupons')::boolean, 'and that coupons exist (not which)');
select t.ok(public.order_offers('outlet-a') ->> 'guest_list' = 'true', 'standard keeps an offers list');
select t.ok((public.check_coupon('outlet-a', ' diwali20 ') ->> 'value')::numeric = 20, 'a coupon''s terms, code case and spaces ignored');
select t.raises($$select public.check_coupon('outlet-a', 'NOPE')$$, 'GR004', 'an unknown code is refused');
select t.raises($$select public.check_coupon('outlet-a', 'OLD')$$, 'GR004', 'an expired code is refused');
select t.raises($$select public.check_coupon('outlet-a', 'SOON')$$, 'GR004', 'a code before its start is refused');
select t.raises($$select public.check_coupon('outlet-a', 'OFF')$$, 'GR004', 'a switched-off code is refused');
select t.raises($$select public.check_coupon('outlet-b', 'DIWALI20')$$, 'GR004', 'another restaurant''s code is unknown here');

-- ---- No offer asked for: nothing changes ----------------------------------------------------
select t.order(:'dosa2', hash => 'h-plain-000000000001') as plain \gset
select t.ok((select subtotal = 160 and total = 160 and discount_status = 'none' and guest_phone is null from t.row(:'plain')), 'an order without a number or code is unchanged');

-- ---- The welcome offer ---------------------------------------------------------------------
select t.order(:'dosa2', '+919876543210', hash => 'h-welcome-0000000001') as welcome \gset
insert into t.toks values ('keep-welcome', :'welcome');
select t.ok((select subtotal = 160 and discount_amount = 16 and total = 144 and discount_status = 'pending' and discount_label = 'Welcome offer'
             and guest_phone = '+919876543210' and guest_phone_hash ~ '^[0-9a-f]{64}$' from t.row(:'welcome')),
  '10% of 160 = 16, waiting for staff to confirm the number; the guest pays 144');
select t.ok((public.order_status((:'welcome'::jsonb ->> 'status_token')::uuid) ->> 'phone_hint') = '•••• 3210', 'the guest''s page shows only the last digits');
select t.ok((public.order_status((:'welcome'::jsonb ->> 'status_token')::uuid) ->> 'discount_status') = 'pending', 'and the discount waiting');
select t.order(:'dosa2', '+919876543210', hash => 'h-welcome-0000000002') as again \gset
select t.ok((select discount_status = 'none' and total = 160 and discount_note like '%already used with this number%' from t.row(:'again')),
  'the same number gets it once; the order says why');
select t.order(:'vada', '+919000000001', hash => 'h-welcome-0000000003') as small \gset
select t.ok((select discount_status = 'none' and total = 40 and discount_note like '%needs an order of at least 100%' from t.row(:'small')), 'below the minimum, no welcome offer');
select t.clear();
select t.order(:'full2', '+919000000002', hash => 'h-welcome-0000000004') as capped \gset
select t.ok((select discount_amount = 50 and total = 590 from t.row(:'capped')), '10% of 640 is capped at 50');

-- ---- Coupons ---------------------------------------------------------------------------
select t.order(:'full2', coupon => 'diwali20', hash => 'h-coupon-00000000001') as diwali \gset
select t.ok((select discount_amount = 100 and total = 540 and discount_status = 'applied' and discount_label = 'Diwali special (DIWALI20)' and coupon_code = 'DIWALI20'
             from t.row(:'diwali')), 'a code without a number applies at once; 20% of 640 capped at 100');
select t.order(:'full2', '+919000000003', 'DIWALI20', hash => 'h-coupon-00000000002') as both \gset
select t.ok((select discount_label = 'Diwali special (DIWALI20)' and discount_amount = 100 and discount_status = 'applied' from t.row(:'both')),
  'one discount per order: the coupon (100) beats the welcome offer (50)');
select t.order(:'dosa2', '+919000000004', 'FLAT30', hash => 'h-coupon-00000000003') as flat \gset
select t.ok((select discount_label = 'Flat 30 (FLAT30)' and discount_amount = 30 and total = 130 from t.row(:'flat')), 'a fixed amount: 30 beats 10% (16)');
select t.ok(public.order_offers('outlet-a') -> 'welcome' is not null, 'the welcome offer stays for other numbers');
select t.ok((select count(*) = 0 from public.orders where discount_id = (select id from public.discounts where kind = 'welcome') and guest_phone = '+919000000004'),
  'the number that used the coupon still has its welcome offer');
select t.clear();
select t.raises($$select t.order('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]', coupon => 'NOPE', hash => 'h-coupon-00000000004')$$, 'GR004', 'an unknown code stops the order, with the reason');
select t.raises($$select t.order('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]', coupon => 'OLD', hash => 'h-coupon-00000000004')$$, 'GR004', 'so does an expired one');
select t.raises($$select t.order('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]', coupon => 'ONEPER', hash => 'h-coupon-00000000004')$$, 'GR004', 'a coupon for numbers needs a number');
select t.raises($$select t.order('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]', coupon => 'bad code!', hash => 'h-coupon-00000000004')$$, 'GR004', 'a malformed code');
select t.raises($$select t.order('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]', '12345', hash => 'h-coupon-00000000004')$$, '22023', 'a malformed number');
-- Once per number, and two uses in all; a cancelled order gives its use back.
select t.order(:'dosa2', '+919100000001', 'ONEPER', hash => 'h-oneper-00000000001') as one1 \gset
insert into t.toks values ('one1', :'one1');
select t.ok((select discount_label = 'Welcome offer' and discount_status = 'pending' from t.row(:'one1')), 'the larger offer wins (welcome 16 over coupon 10)');
select t.clear();
select t.order(:'vada', '+919100000002', 'ONEPER', hash => 'h-oneper-00000000002') as one2 \gset
insert into t.toks values ('one2', :'one2');
select t.ok((select discount_label = 'One each (ONEPER)' and discount_status = 'pending' and total = 30 from t.row(:'one2')), 'a coupon for numbers waits for staff too');
select t.raises($$select t.order('[{"dish_id":"a0000000-0000-0000-0000-0000000000e4","quantity":1}]', '+919100000002', 'ONEPER', hash => 'h-oneper-00000000003')$$, 'GR004', 'once per number');
select t.order(:'vada', '+919100000003', 'ONEPER', hash => 'h-oneper-00000000004') as one3 \gset
insert into t.toks values ('one3', :'one3');
select t.raises($$select t.order('[{"dish_id":"a0000000-0000-0000-0000-0000000000e4","quantity":1}]', '+919100000004', 'ONEPER', hash => 'h-oneper-00000000005')$$, 'GR004', 'and two uses in all');
select t.raises($$select public.check_coupon('outlet-a', 'ONEPER')$$, 'GR004', 'the sheet hears it is used up');
select public.guest_cancel_order((:'one3'::jsonb ->> 'status_token')::uuid);
select t.ok((select discount_status = 'pending' from t.row(:'one3')), 'a cancelled order keeps its record');
select t.order(:'vada', '+919100000004', 'ONEPER', hash => 'h-oneper-00000000006') as one4 \gset
select t.ok((select discount_label = 'One each (ONEPER)' from t.row(:'one4')), 'but no longer counts as a use');
select t.clear();

-- ---- A guest changing their order: worked out again ---------------------------------------
select t.change(t.tok('keep-welcome'), '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":4}]') as c1 \gset
select t.ok((select subtotal = 320 and discount_amount = 32 and total = 288 and discount_status = 'pending' from t.row(t.tok('keep-welcome'))), 'a bigger order: 10% of 320');
select t.ok((:'c1'::jsonb ->> 'total')::numeric = 288 and (:'c1'::jsonb ->> 'subtotal')::numeric = 320, 'the guest sees the new amounts');
reset role;
-- Staff confirm the number at the counter.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
update public.orders set discount_status = 'applied' where id = (t.tok('keep-welcome') ->> 'order_id')::uuid;
commit;
set role service_role;
select t.change(t.tok('keep-welcome'), '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":3}]');
select t.ok((select discount_status = 'applied' and discount_amount = 24 and total = 216 from t.row(t.tok('keep-welcome'))), 'a number staff confirmed stays confirmed');
select t.change(t.tok('keep-welcome'), '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]');
select t.ok((select discount_status = 'none' and discount_amount = 0 and total = 80 and discount_note like '%needs an order of at least 100%' from t.row(t.tok('keep-welcome'))),
  'below the minimum the offer goes, with the reason');
select t.change(t.tok('keep-welcome'), :'dosa2');
select t.ok((select discount_status = 'pending' and total = 144 from t.row(t.tok('keep-welcome'))), 'and comes back above it, for staff to confirm again');
reset role;
update public.orders set status = 'new' where id = (:'diwali'::jsonb ->> 'order_id')::uuid;
update public.discounts set ends_on = (select d - 1 from t.today) where code = 'DIWALI20';
set role service_role;
select public.guest_change_order((:'diwali'::jsonb ->> 'status_token')::uuid, :'full2', '', '');
select t.ok((select discount_status = 'none' and total = 640 and discount_note like 'Coupon DIWALI20 no longer applies: This coupon has expired.%' from t.row(:'diwali')),
  'a coupon that ended meanwhile doesn''t block the change; it is dropped with the reason');
reset role;
update public.discounts set ends_on = null where code = 'DIWALI20';
update public.orders set status = 'served' where id = (:'diwali'::jsonb ->> 'order_id')::uuid;

-- ---- Staff: confirm or remove, nothing else -------------------------------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
update public.orders set discount_status = 'removed' where id = (t.tok('keep-welcome') ->> 'order_id')::uuid;
select t.ok((select total = 160 from public.orders where id = (t.tok('keep-welcome') ->> 'order_id')::uuid), 'removing the discount puts the total back');
update public.orders set discount_status = 'applied' where id = (t.tok('keep-welcome') ->> 'order_id')::uuid;
select t.ok((select total = 144 from public.orders where id = (t.tok('keep-welcome') ->> 'order_id')::uuid), 'and applying takes it off again');
select t.raises($$update public.orders set discount_status = 'pending' where id = (t.tok('keep-welcome') ->> 'order_id')::uuid$$, '42501', 'confirmed can''t go back to waiting');
select t.raises($$update public.orders set discount_status = 'none' where id = (t.tok('keep-welcome') ->> 'order_id')::uuid$$, '42501', 'nor disappear');
select t.raises($$update public.orders set discount_status = 'applied' where id = (t.tok('one4') ->> 'order_id')::uuid and false or discount_status = 'none'$$, '42501', 'an order without a discount can''t be given one');
select t.raises($$update public.orders set discount_amount = 500$$, '42501', 'staff can''t set the amount');
select t.raises($$update public.orders set total = 1$$, '42501', 'nor the total');
-- Offers: the team manages its own, within the rules.
insert into public.discounts (account_id, kind, name, code, value_type, value) values ('a0000000-0000-0000-0000-00000000000a', 'coupon', 'New year', 'NY2027', 'percent', 15);
select t.raises($$insert into public.discounts (account_id, kind, name, code, value_type, value) values ('a0000000-0000-0000-0000-00000000000a', 'coupon', 'Dup', 'NY2027', 'percent', 5)$$, '23505', 'codes are unique per restaurant');
select t.raises($$insert into public.discounts (account_id, kind, name, value_type, value, needs_phone, once_per_phone) values ('a0000000-0000-0000-0000-00000000000a', 'welcome', 'Second', 'percent', 5, true, true)$$, '23505', 'one welcome offer per restaurant');
select t.raises($$insert into public.discounts (account_id, kind, name, code, value_type, value) values ('a0000000-0000-0000-0000-00000000000a', 'coupon', 'Lower', 'ny', 'percent', 5)$$, '23514', 'codes are 3 to 20 capital letters and digits');
select t.raises($$insert into public.discounts (account_id, kind, name, code, value_type, value) values ('a0000000-0000-0000-0000-00000000000a', 'coupon', 'Too much', 'ALL', 'percent', 120)$$, '23514', 'at most 100%');
select t.raises($$insert into public.discounts (account_id, kind, name, code, value_type, value, starts_on, ends_on) values ('a0000000-0000-0000-0000-00000000000a', 'coupon', 'Backwards', 'BACK', 'percent', 5, '2027-01-10', '2027-01-01')$$, '23514', 'dates the right way round');
select t.raises($$insert into public.discounts (account_id, kind, name, code, value_type, value) values ('b0000000-0000-0000-0000-00000000000b', 'coupon', 'Theirs', 'THEIRS', 'percent', 5)$$, '42501', 'not for another restaurant');
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', true);
select t.eq((select count(*) from public.discounts), 0, 'another restaurant sees none of these offers');
with x as (update public.orders set discount_status = 'removed' returning 1) select t.eq((select count(*) from x), 0, 'nor can touch these orders');
commit;
-- The total always matches, whoever writes.
select t.raises($$update public.orders set total = total + 1 where id = (t.tok('one1') ->> 'order_id')::uuid$$, '23514', 'the total always equals subtotal less the discount');

-- ---- The offers list: its own consent, never bundled ------------------------------------------
set role service_role;
select t.order(:'dosa2', '+919200000001', consent => 'I agree that A may contact me.', hash => 'h-list-000000000001') as listed \gset
select t.ok((select first_order_id = (:'listed'::jsonb ->> 'order_id')::uuid and consent_text = 'I agree that A may contact me.' from public.guest_contacts where phone = '+919200000001'),
  'with consent, the number joins the offers list, noting the order');
select t.order(:'dosa2', '+919200000002', hash => 'h-list-000000000002') as unlisted \gset
select t.eq((select count(*) from public.guest_contacts where phone = '+919200000002'), 0, 'without it, the discount still applies but the list stays empty');
select t.ok((select discount_status = 'pending' from t.row(:'unlisted')), '(the discount needs no consent to offers)');
reset role;
-- Asked to be forgotten: the number goes from the orders too; its offer can't be claimed again.
delete from public.guest_contacts where phone = '+919200000001';
select t.ok((select guest_phone is null and guest_phone_hash is not null from t.row(:'listed')), 'deleting a guest erases their number from orders, keeping the hash');
set role service_role;
select t.clear();
select t.order(:'dosa2', '+919200000001', hash => 'h-list-000000000003') as returned \gset
select t.ok((select discount_status = 'none' from t.row(:'returned')), 'so the welcome offer isn''t given twice');
select t.ok((public.order_status((:'listed'::jsonb ->> 'status_token')::uuid) ->> 'phone_hint') = '', 'the forgotten order shows no digits');
reset role;

-- ---- The plan switch -------------------------------------------------------------------
update public.plans set allows_discounts = false where code = 'standard';
set role service_role;
select t.clear();
select t.ok(public.order_offers('outlet-a') is null, 'switched off by GRWSURE: no offers on the sheet');
select t.raises($$select public.check_coupon('outlet-a', 'FLAT30')$$, 'GR004', 'codes are refused');
select t.raises($$select t.order('[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":2}]', coupon => 'FLAT30', hash => 'h-plan-000000000001')$$, 'GR004', 'including when ordering');
select t.order(:'dosa2', '+919300000001', hash => 'h-plan-000000000002') as noplan \gset
select t.ok((select discount_status = 'none' and total = 160 from t.row(:'noplan')), 'a number gets no welcome offer');
reset role;
update public.plans set allows_discounts = true where code = 'standard';
select t.ok((select bool_and(allows_discounts) from public.plans), 'every plan includes discounts by default');

-- The website server only: guests and signed-in users can't call these directly.
set role anon;
select t.raises($$select public.order_offers('outlet-a')$$, '42501', 'guests go through the website (offers)');
select t.raises($$select public.check_coupon('outlet-a', 'FLAT30')$$, '42501', 'guests go through the website (coupons)');
select t.raises($$select public.place_order('outlet-a', 'menu', 'tablea1', '[]', '', '', 'xxxxxxxxxxxxxxxxxxxx', null, null, null)$$, '42501', 'guests go through the website (ordering)');
reset role;
set role authenticated;
select t.raises($$select app.pick_discount('a0000000-0000-0000-0000-00000000000a', 'Asia/Kolkata', 100, null, null, true, null)$$, '42501', 'no one picks discounts directly');
reset role;

-- ---- Marketing: orders of guests on the offers list, and how offers did ----------------------
set role service_role;
select t.clear();
select t.order(:'full2', '+919400000001', consent => 'I agree.', hash => 'h-mkt-0000000000001') as m1 \gset
select t.clear();
select t.order(:'dosa2', '+919400000001', hash => 'h-mkt-0000000000002') as m2 \gset
select t.clear();
select t.order(:'vada', '+919400000001', hash => 'h-mkt-0000000000003') as m3 \gset
select public.guest_cancel_order((:'m3'::jsonb ->> 'status_token')::uuid);
reset role;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select t.ok((select orders = 2 and spent = 590 + 160 and favourite = 'Biryani' and last_order_at >= first_order_at
             from public.guest_insights('a0000000-0000-0000-0000-00000000000a') g join public.guest_contacts c on c.id = g.contact_id where c.phone = '+919400000001'),
  'a listed guest''s orders: 2 (cancelled left out), 750 spent, favourite by quantity');
select t.ok((select uses >= 1 and discount_given > 0 and sales > 0 from public.discount_results('a0000000-0000-0000-0000-00000000000a') r
             join public.discounts d on d.id = r.discount_id where d.kind = 'welcome'), 'how the welcome offer did');
select t.eq((select count(*) from public.discount_results('a0000000-0000-0000-0000-00000000000a') r join public.discounts d on d.id = r.discount_id where d.code = 'OFF'), 0, 'an unused offer has no results');
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', true);
select t.eq((select count(*) from public.guest_insights('a0000000-0000-0000-0000-00000000000a')), 0, 'another restaurant sees no guests');
select t.eq((select count(*) from public.discount_results('a0000000-0000-0000-0000-00000000000a')), 0, 'nor offer results');
commit;

-- ---- Numbers are erased from orders after 30 days ---------------------------------------
set role service_role;
select t.clear();
select t.order(:'dosa2', '+919500000001', hash => 'h-age-0000000000001') as aged \gset
select t.clear();
select t.order(:'dosa2', '+919500000002', hash => 'h-age-0000000000002') as fresh \gset
reset role;
update public.orders set created_at = now() - interval '31 days' where id = (:'aged'::jsonb ->> 'order_id')::uuid;
select t.eq(app.clear_old_order_phones(30), 1, 'one order is past 30 days');
select t.ok((select guest_phone is null and guest_phone_hash is not null and discount_label = 'Welcome offer' from t.row(:'aged')), 'its number is erased; the hash and discount stay');
select t.ok((select guest_phone = '+919500000002' from t.row(:'fresh')), 'a recent order keeps the number for staff');
select t.eq(app.clear_old_order_phones(30), 0, 'running again clears nothing more');
set role service_role;
select t.clear();
select t.order(:'dosa2', '+919500000001', hash => 'h-age-0000000000003') as aged2 \gset
select t.ok((select discount_status = 'none' from t.row(:'aged2')), 'the welcome offer still counts as used for that number');
reset role;
set role authenticated;
select t.raises($$select app.clear_old_order_phones(0)$$, '42501', 'only the scheduler and the owner run the clearing');
reset role;

select 'ALL DATABASE TESTS PASSED' as result;
