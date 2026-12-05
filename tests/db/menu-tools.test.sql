-- Menu tools and billing controls (migration 20261206000000_menu_tools.sql).
-- Fixed ids: staff 5..., owner A a..., owner B b...
\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('50000000-0000-0000-0000-000000000001', 'staff@example.test'),
  ('a0000000-0000-0000-0000-000000000001', 'owner-a@example.test'),
  ('b0000000-0000-0000-0000-000000000001', 'owner-b@example.test');
insert into public.staff (user_id) values ('50000000-0000-0000-0000-000000000001');

create schema t;
create function t.eq(actual bigint, expected bigint, msg text) returns void language plpgsql as $$
begin if actual is distinct from expected then
  raise exception 'TEST FAILED: % (expected %, got %)', msg, expected, actual; end if; end $$;
create function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'TEST FAILED: %', msg; end if; end $$;
create function t.refused(stmt text, code text, msg text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    if sqlstate = code then return; end if;
    raise exception 'TEST FAILED: % (expected %, got % %)', msg, code, sqlstate, sqlerrm;
  end;
  raise exception 'TEST FAILED: % (statement was accepted)', msg;
end $$;
grant usage on schema t to anon, authenticated;
grant execute on all functions in schema t to anon, authenticated;

insert into public.accounts (id, name, plan_id, status) values
  ('a0000000-0000-0000-0000-00000000000a', 'Restaurant A', (select id from public.plans where code = 'standard'), 'active'),
  ('b0000000-0000-0000-0000-00000000000b', 'Restaurant B', (select id from public.plans where code = 'standard'), 'active');
insert into public.memberships (account_id, user_id) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-000000000001');
insert into public.outlets (id, account_id, slug, name) values
  ('a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-00000000000a', 'outlet-a', 'Outlet A'),
  ('a0000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-00000000000a', 'outlet-a-rooftop', 'Rooftop A'),
  ('b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-00000000000b', 'outlet-b', 'Outlet B');
insert into public.menus (id, account_id, outlet_id, slug, title, starts_on, ends_on, settings) values
  ('a0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 'menu', 'Menu A',
   '2026-12-20', '2026-12-31',
   '{"offer": {"title": "Duo", "price": 300, "dish_ids": ["a0000000-0000-0000-0000-0000000000e1", "a0000000-0000-0000-0000-0000000000e2", "a0000000-0000-0000-0000-0000000000e9"]}}');
insert into public.categories (id, account_id, menu_id, name, sort_order, translations) values
  ('a0000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000c1', 'Biryani', 1, '{"ta": {"name": "பிரியாணி"}}'),
  ('a0000000-0000-0000-0000-0000000000d2', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000c1', 'Old', 2, '{}');
update public.categories set deleted_at = now() where id = 'a0000000-0000-0000-0000-0000000000d2';
insert into public.dishes (id, account_id, category_id, name, price, veg, options, tags, translations) values
  ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d1', 'Chicken Biryani', null, false,
   '[{"label": "Half", "price": 180}, {"label": "Full", "price": 320}]', '{spicy}', '{"hi": {"name": "चिकन बिरयानी", "detail": "मसालेदार"}}'),
  ('a0000000-0000-0000-0000-0000000000e2', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d1', 'Egg Biryani', 160, false, '[]', '{egg}', '{}');
-- A removed dish is not copied, and drops out of the copied offer.
insert into public.dishes (id, account_id, category_id, name, price, deleted_at) values
  ('a0000000-0000-0000-0000-0000000000e9', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d1', 'Gone', 10, now());
select app.publish_menu_unchecked('a0000000-0000-0000-0000-0000000000c1', null);

-- ---- Publishing freezes sizes, labels and translations ---------------------------
select t.ok((select v.snapshot #> '{categories,0,dishes,0,options,1,price}' = '320'::jsonb
               and v.snapshot #> '{categories,0,dishes,0,tags}' = '["spicy"]'::jsonb
               and v.snapshot #>> '{categories,0,dishes,0,translations,hi,name}' = 'चिकन बिरयानी'
               and v.snapshot #>> '{categories,0,translations,ta,name}' = 'பிரியாணி'
               and v.snapshot ? 'menu' and v.snapshot -> 'menu' ? 'translations'
             from public.menu_versions v join public.menus m on m.published_version_id = v.id
             where m.id = 'a0000000-0000-0000-0000-0000000000c1'), 'snapshot includes sizes, labels and translations');

-- ---- Rules on the new columns ------------------------------------------------------
select t.refused($$update public.dishes set tags = '{fish}' where id = 'a0000000-0000-0000-0000-0000000000e2'$$, '23514', 'unknown food label refused');
select t.refused($$update public.dishes set options = '{"label": "Half"}' where id = 'a0000000-0000-0000-0000-0000000000e2'$$, '23514', 'sizes must be a list');
select t.refused($$update public.dishes set options = '[{"label": "Half", "price": -1}]' where id = 'a0000000-0000-0000-0000-0000000000e2'$$, '23514', 'size price cannot be negative');
select t.refused($$update public.dishes set options = '[{"label": "", "price": 1}]' where id = 'a0000000-0000-0000-0000-0000000000e2'$$, '23514', 'size needs a name');
select t.refused($$update public.dishes set options = '[{"label": "Half", "price": "180"}]' where id = 'a0000000-0000-0000-0000-0000000000e2'$$, '23514', 'size price must be a number');
select t.refused($$update public.dishes set options = '[{"label":"a","price":1},{"label":"b","price":1},{"label":"c","price":1},{"label":"d","price":1},{"label":"e","price":1},{"label":"f","price":1},{"label":"g","price":1}]' where id = 'a0000000-0000-0000-0000-0000000000e2'$$, '23514', 'at most six sizes');
select t.refused($$update public.dishes set translations = '{"fr": {"name": "Biryani"}}' where id = 'a0000000-0000-0000-0000-0000000000e2'$$, '23514', 'only Tamil, Malayalam and Hindi');
select t.refused($$update public.dishes set translations = '{"ta": {"price": "5"}}' where id = 'a0000000-0000-0000-0000-0000000000e2'$$, '23514', 'only name and description are translated on a dish');
select t.refused($$update public.dishes set translations = '{"ta": {"name": 5}}' where id = 'a0000000-0000-0000-0000-0000000000e2'$$, '23514', 'translations are text');
select t.refused($$update public.categories set translations = '{"ta": {"detail": "x"}}' where id = 'a0000000-0000-0000-0000-0000000000d1'$$, '23514', 'categories translate only their name');
select t.refused($$update public.menus set shown_from = '07:00' where id = 'a0000000-0000-0000-0000-0000000000c1'$$, '23514', 'daily hours come in pairs');
select t.refused($$update public.menus set shown_from = '07:00', shown_until = '07:00' where id = 'a0000000-0000-0000-0000-0000000000c1'$$, '23514', 'daily hours must differ');
update public.menus set shown_from = '18:00', shown_until = '02:00' where id = 'a0000000-0000-0000-0000-0000000000c1';
select t.eq((select count(*) from public.menus where shown_until = '02:00'), 1, 'hours past midnight are allowed');
select t.refused($$update public.outlets set logo_path = 'b0000000-0000-0000-0000-00000000000b/b0000000-0000-0000-0000-0000000000b1/logo-x.png' where id = 'a0000000-0000-0000-0000-0000000000a1'$$, '23514', 'a venue cannot use another account''s logo');
select t.refused($$update public.outlets set price_note = repeat('x', 201) where id = 'a0000000-0000-0000-0000-0000000000a1'$$, '23514', 'price note is short');
select t.refused($$update public.accounts set status = 'paused' where id = 'a0000000-0000-0000-0000-00000000000a'$$, '23514', 'unknown account status refused');

-- ---- Owner A: edits their venue, copies menus, cannot touch billing -----------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
update public.outlets set price_note = 'Prices exclude 5% GST',
  logo_path = 'a0000000-0000-0000-0000-00000000000a/a0000000-0000-0000-0000-0000000000a1/logo-abc123.png'
  where id = 'a0000000-0000-0000-0000-0000000000a1';
select t.eq((select count(*) from public.outlets where price_note like 'Prices exclude%' and logo_path like '%/logo-abc123.png'), 1, 'owner sets price note and own logo');
update public.accounts set paid_until = '2030-01-01', status = 'active' where id = 'a0000000-0000-0000-0000-00000000000a';
commit;
select t.eq((select count(*) from public.accounts where paid_until is not null), 0, 'owner cannot change billing or status');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select t.ok(public.copy_menu('a0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-0000000000a2', ' Menu A 2027 ', 'menu') is not null, 'owner copies a menu to another of their venues');
commit;
select t.ok((select m.title = 'Menu A 2027' and m.published_version_id is null and m.starts_on is null and m.ends_on is null
               and m.shown_from = '18:00' and m.shown_until = '02:00'
             from public.menus m where m.outlet_id = 'a0000000-0000-0000-0000-0000000000a2'), 'copy is an undated draft with the same hours');
select t.eq((select count(*) from public.categories c join public.menus m on m.id = c.menu_id
             where m.outlet_id = 'a0000000-0000-0000-0000-0000000000a2'), 1, 'archived categories are not copied');
select t.ok((select c.translations #>> '{ta,name}' = 'பிரியாணி' from public.categories c join public.menus m on m.id = c.menu_id
             where m.outlet_id = 'a0000000-0000-0000-0000-0000000000a2'), 'category translations are copied');
select t.eq((select count(*) from public.dishes d join public.categories c on c.id = d.category_id join public.menus m on m.id = c.menu_id
             where m.outlet_id = 'a0000000-0000-0000-0000-0000000000a2'), 2, 'live dishes are copied, removed ones are not');
select t.ok((select d.options = '[{"label": "Half", "price": 180}, {"label": "Full", "price": 320}]'::jsonb and d.tags = '{spicy}' and d.translations #>> '{hi,name}' = 'चिकन बिरयानी'
             from public.dishes d join public.categories c on c.id = d.category_id join public.menus m on m.id = c.menu_id
             where m.outlet_id = 'a0000000-0000-0000-0000-0000000000a2' and d.name = 'Chicken Biryani'), 'sizes, labels and translations are copied');
select t.ok((select (m.settings #> '{offer,dish_ids}') = (select jsonb_agg(d.id::text order by d.name)
               from public.dishes d join public.categories c on c.id = d.category_id where c.menu_id = m.id)
             from public.menus m where m.outlet_id = 'a0000000-0000-0000-0000-0000000000a2'), 'the offer points at the copied dishes only');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select t.refused($$select public.copy_menu('a0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-0000000000a1', 'Same', 'menu')$$, '23505', 'a copy needs its own address in the venue');
select t.refused($$select public.copy_menu('a0000000-0000-0000-0000-0000000000c1', 'b0000000-0000-0000-0000-0000000000b1', 'Into B', 'into-b')$$, '42501', 'owner cannot copy into another account''s venue');
select t.refused($$select public.copy_menu('a0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-0000000000a1', '  ', 'blank')$$, '22023', 'a copy needs a title');
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', true);
select t.refused($$select public.copy_menu('a0000000-0000-0000-0000-0000000000c1', 'b0000000-0000-0000-0000-0000000000b1', 'Stolen', 'stolen')$$, '42501', 'owner B cannot copy A''s menu');
commit;
begin;
set local role anon;
select t.refused($$select public.copy_menu('a0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-0000000000a1', 'Guest', 'guest')$$, '42501', 'guests cannot copy menus');
commit;

-- ---- Cancelled: guests see nothing, the team still sees everything -------------------
begin;
set local role anon;
select t.eq((select count(*) from public.menus where account_id = 'a0000000-0000-0000-0000-00000000000a'), 1, 'guests see A''s published menu while online');
select t.ok((select online and feedback from public.outlet_features('outlet-a')), 'online with feedback while active');
commit;

update public.accounts set status = 'cancelled', paid_until = '2026-11-30', billing_note = 'Stopped paying'
  where id = 'a0000000-0000-0000-0000-00000000000a';

begin;
set local role anon;
select t.eq((select count(*) from public.menus where account_id = 'a0000000-0000-0000-0000-00000000000a'), 0, 'guests cannot read a cancelled account''s menus');
select t.eq((select count(*) from public.menu_versions where account_id = 'a0000000-0000-0000-0000-00000000000a'), 0, 'or their published versions');
select t.eq((select count(*) from public.outlets where slug = 'outlet-a'), 1, 'the venue name is still readable for the "not available" page');
select t.ok((select not online and not feedback and not guest_list from public.outlet_features('outlet-a')), 'offline, without feedback or guest list');
select t.ok((select online from public.outlet_features('outlet-b')), 'other customers stay online');
select t.eq((select count(*) from public.menus where account_id = 'b0000000-0000-0000-0000-00000000000b'), 0, 'B has no published menu (sanity)');
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select t.eq((select count(*) from public.menus), 2, 'the cancelled owner still sees and can edit their menus');
select t.ok((select status = 'cancelled' and billing_note = 'Stopped paying' from public.accounts), 'the owner can read their account status');
commit;

-- Suspended (not cancelled) stays online.
update public.accounts set status = 'suspended' where id = 'a0000000-0000-0000-0000-00000000000a';
begin;
set local role anon;
select t.eq((select count(*) from public.menus where account_id = 'a0000000-0000-0000-0000-00000000000a'), 1, 'suspended accounts stay online');
select t.ok((select online and not feedback from public.outlet_features('outlet-a')), 'suspended: online, no feedback');
commit;

-- ---- Staff: billing and deleting -------------------------------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-000000000001', true);
update public.accounts set status = 'cancelled', paid_until = '2027-01-31', billing_note = 'Annual, UPI'
  where id = 'a0000000-0000-0000-0000-00000000000a';
select t.eq((select count(*) from public.accounts where paid_until = '2027-01-31' and status = 'cancelled'), 1, 'staff record payments and cancel');
select t.refused($$update public.accounts set billing_note = repeat('x', 501) where id = 'a0000000-0000-0000-0000-00000000000a'$$, '23514', 'billing note is short');
delete from public.accounts where id = 'a0000000-0000-0000-0000-00000000000a';
commit;
select t.eq((select count(*) from public.accounts where id = 'a0000000-0000-0000-0000-00000000000a'), 0, 'staff can delete an account');
select t.eq((select count(*) from public.menus where account_id = 'a0000000-0000-0000-0000-00000000000a')
          + (select count(*) from public.dishes where account_id = 'a0000000-0000-0000-0000-00000000000a')
          + (select count(*) from public.menu_versions where account_id = 'a0000000-0000-0000-0000-00000000000a')
          + (select count(*) from public.outlets where account_id = 'a0000000-0000-0000-0000-00000000000a'), 0, 'everything of the account goes with it');
select t.eq((select count(*) from public.accounts where id = 'b0000000-0000-0000-0000-00000000000b'), 1, 'other accounts are untouched');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', true);
delete from public.accounts;
commit;
select t.eq((select count(*) from public.accounts where id = 'b0000000-0000-0000-0000-00000000000b'), 1, 'owners cannot delete their account');

select 'ALL DATABASE TESTS PASSED' as result;
