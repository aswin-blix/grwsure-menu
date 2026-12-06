-- Text-message codes for discount numbers: sending limits, checking codes, one-time tokens
-- that apply the discount, and who may use them. Any failure raises and stops psql.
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

create table t.tok (name text primary key, token uuid);
grant select, insert on t.tok to service_role;
create function t.code(p_phone text, p_code text) returns uuid language sql as $$ select public.request_phone_code('outlet-a', p_phone, p_code) $$;
create function t.age(p_phone text, p_by interval) returns void language sql security definer as $$
  update public.phone_codes set created_at = created_at - p_by where phone_hash = app.phone_hash('a0000000-0000-0000-0000-00000000000a', p_phone);
$$;
grant execute on all functions in schema t to service_role;

set role service_role;
-- ---- Sending ---------------------------------------------------------------------
select t.raises($$select t.code('98765', '123456')$$, 'GR005', 'a malformed number is refused');
select t.raises($$select t.code('+919876500001', '12ab56')$$, 'GR005', 'a code is six digits');
select t.raises($$select public.request_phone_code('outlet-b', '+919876500001', '123456')$$, 'GR005', 'a venue without ordering sends no codes');
select t.ok(t.code('+919876500001', '111111') is not null, 'a code is stored');
select t.ok((select code_hash <> '111111' and code_hash ~ '^[0-9a-f]{64}$' from public.phone_codes), 'only its hash');
select t.raises($$select t.code('+919876500001', '222222')$$, 'GR005', 'one code every 30 seconds');
select t.age('+919876500001', '1 minute');
select t.code('+919876500001', '222222');
select t.age('+919876500001', '1 minute');
select t.code('+919876500001', '333333');
select t.age('+919876500001', '1 minute');
select t.raises($$select t.code('+919876500001', '444444')$$, 'GR005', 'at most three per 15 minutes');
select t.code('+919876500002', '555555');
-- A code that couldn't be sent doesn't count.
select public.drop_phone_code((select id from public.phone_codes where phone_hash = app.phone_hash('a0000000-0000-0000-0000-00000000000a', '+919876500002')));
select t.ok(t.code('+919876500002', '555555') is not null, 'a dropped code doesn''t hold the next one back');

-- ---- Checking ------------------------------------------------------------------------------
select t.ok(public.verify_phone_code('outlet-a', '+919876500001', '111111') is null, 'only the latest code counts');
select t.ok(public.verify_phone_code('outlet-a', '+919876500001', 'abc') is null, 'a malformed guess is a wrong try');
select t.raises($$select public.verify_phone_code('outlet-a', '+919876500009', '333333')$$, 'GR005', 'no code for this number');
select t.raises($$select public.verify_phone_code('outlet-b', '+919876500001', '333333')$$, 'GR005', 'another venue''s code is not this one');
insert into t.tok values ('a', public.verify_phone_code('outlet-a', '+919876500001', '333333'));
select t.ok((select token is not null from t.tok where name = 'a'), 'the right code gives a token');
select t.raises($$select public.verify_phone_code('outlet-a', '+919876500001', '333333')$$, 'GR005', 'a code is used once');
-- Five wrong tries, then the code is spent.
select t.ok(public.verify_phone_code('outlet-a', '+919876500002', '000000') is null, 'wrong 1');
select t.ok(public.verify_phone_code('outlet-a', '+919876500002', '000000') is null, 'wrong 2');
select t.ok(public.verify_phone_code('outlet-a', '+919876500002', '000000') is null, 'wrong 3');
select t.ok(public.verify_phone_code('outlet-a', '+919876500002', '000000') is null, 'wrong 4');
select t.ok(public.verify_phone_code('outlet-a', '+919876500002', '000000') is null, 'wrong 5');
select t.raises($$select public.verify_phone_code('outlet-a', '+919876500002', '555555')$$, 'GR005', 'after five wrong tries even the right code is refused');
select t.code('+919876500003', '666666');
select t.age('+919876500003', '11 minutes');
select t.raises($$select public.verify_phone_code('outlet-a', '+919876500003', '666666')$$, 'GR005', 'codes expire after 10 minutes');

-- ---- The order ---------------------------------------------------------------------------------
insert into t.toks select 'o1', t.place('tablea1', '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":2}]', 'hash-phone-00000001', '+919876500001');
select t.ok((select discount_status = 'pending' and phone_verified_at is null from public.orders where id = t.id('o1')), 'a welcome offer waits for the check');
insert into t.toks select 'o2', t.place('tablea1', '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","quantity":1}]', 'hash-phone-00000002', '+919876500004');
select t.ok(not public.confirm_order_phone(t.id('o2'), (select token from t.tok where name = 'a')), 'a token for another number does nothing');
select t.ok(public.confirm_order_phone(t.id('o1'), (select token from t.tok where name = 'a')), 'the token checks the order''s number');
select t.ok((select discount_status = 'applied' and phone_verified_at is not null from public.orders where id = t.id('o1')), 'checked: the discount is applied at once');
select t.ok(not public.confirm_order_phone(t.id('o2'), (select token from t.tok where name = 'a')), 'a token is used once');
select t.eq((select (public.order_status(status_token) ->> 'phone_verified')::boolean::int from public.orders where id = t.id('o1')), 1, 'the guest''s page knows');
-- A token older than 30 minutes is no use.
select t.age('+919876500004', '1 minute');
select t.code('+919876500004', '777777');
insert into t.tok values ('old', public.verify_phone_code('outlet-a', '+919876500004', '777777'));
reset role;
update public.phone_codes set verified_at = now() - interval '31 minutes' where token = (select token from t.tok where name = 'old');
set role service_role;
select t.ok(not public.confirm_order_phone(t.id('o2'), (select token from t.tok where name = 'old')), 'tokens last 30 minutes');
reset role;

-- A different number later: no longer checked; staff then confirm as before.
update public.orders set guest_phone_hash = app.phone_hash('a0000000-0000-0000-0000-00000000000a', '+919876500005') where id = t.id('o1');
select t.ok((select phone_verified_at is null from public.orders where id = t.id('o1')), 'another number is not the checked one');

-- ---- Venue limit, and who may use any of this -----------------------------------------------------
insert into public.phone_codes (account_id, outlet_id, phone_hash, code_hash)
  select 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', app.phone_hash('a0000000-0000-0000-0000-00000000000a', '+9198' || lpad(n::text, 8, '0')), repeat('0', 64)
  from generate_series(1, 100) n;
set role service_role;
select t.raises($$select t.code('+919876500077', '888888')$$, 'GR005', 'at most 100 codes per venue per hour');
reset role;
set role authenticated;
select t.as_a();
select t.raises($$select count(*) from public.phone_codes$$, '42501', 'the team cannot read codes');
select t.raises($$select public.request_phone_code('outlet-a', '+919876500001', '123456')$$, '42501', 'nor send them directly');
select t.raises($$select public.confirm_order_phone(gen_random_uuid(), gen_random_uuid())$$, '42501', 'nor mark numbers checked');
reset role;
set role anon;
select t.raises($$select public.verify_phone_code('outlet-a', '+919876500001', '123456')$$, '42501', 'guests go through the website');
reset role;
delete from public.accounts where id = 'a0000000-0000-0000-0000-00000000000a';
select t.eq((select count(*) from public.phone_codes), 0, 'deleting the account removes its codes');

select 'ALL DATABASE TESTS PASSED' as result;
