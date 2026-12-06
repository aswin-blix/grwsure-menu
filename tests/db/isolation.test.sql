-- Access-rule tests for the foundation migration. Any failure raises and stops psql.
-- Fixed ids: staff 5..., owner A a..., owner B b...
\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('50000000-0000-0000-0000-000000000001', 'staff@example.test'),
  ('a0000000-0000-0000-0000-000000000001', 'owner-a@example.test'),
  ('b0000000-0000-0000-0000-000000000001', 'owner-b@example.test');
insert into public.staff (user_id) values ('50000000-0000-0000-0000-000000000001');

create schema t;
create function t.fail(msg text) returns void language plpgsql as $$
begin raise exception 'TEST FAILED: %', msg; end $$;
create function t.eq(actual bigint, expected bigint, msg text) returns void language plpgsql as $$
begin if actual is distinct from expected then
  raise exception 'TEST FAILED: % (expected %, got %)', msg, expected, actual; end if; end $$;
grant usage on schema t to anon, authenticated;
grant execute on all functions in schema t to anon, authenticated;

-- ---- Staff sets up two customers --------------------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-000000000001', true);

insert into public.accounts (id, name, kind, plan_id) values
  ('a0000000-0000-0000-0000-00000000000a', 'Restaurant A', 'restaurant', (select id from public.plans where code = 'basic')),
  ('b0000000-0000-0000-0000-00000000000b', 'Hotel B', 'hotel', (select id from public.plans where code = 'premium'));
insert into public.memberships (account_id, user_id) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-000000000001');
insert into public.outlets (id, account_id, slug, name) values
  ('a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-00000000000a', 'restaurant-a', 'Restaurant A'),
  ('b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-00000000000b', 'hotel-b-cafe', 'Hotel B Cafe'),
  ('b0000000-0000-0000-0000-0000000000b2', 'b0000000-0000-0000-0000-00000000000b', 'hotel-b-grill', 'Hotel B Grill');

do $$ begin
  begin
    insert into public.outlets (account_id, slug, name) values ('a0000000-0000-0000-0000-00000000000a', 'admin', 'Reserved');
    perform t.fail('reserved outlet slug was accepted');
  exception when check_violation then null; end;
  begin
    insert into public.outlets (account_id, slug, name) values ('b0000000-0000-0000-0000-00000000000b', 'restaurant-a', 'Copy');
    perform t.fail('duplicate outlet slug was accepted');
  exception when unique_violation then null; end;
  begin
    insert into public.outlets (account_id, slug, name) values ('a0000000-0000-0000-0000-00000000000a', 'Bad Slug', 'Bad');
    perform t.fail('malformed outlet slug was accepted');
  exception when check_violation then null; end;
end $$;
commit;

-- ---- Each owner builds a menu -----------------------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
insert into public.menus (id, account_id, outlet_id, slug, title) values
  ('a0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 'menu', 'Menu A');
insert into public.categories (id, account_id, menu_id, name) values
  ('a0000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000c1', 'Starters');
-- Any number of dishes per category is allowed.
insert into public.dishes (id, account_id, category_id, name, price, veg, sort_order) values
  ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d1', 'Gobi 65', 150, true, 1),
  ('a0000000-0000-0000-0000-0000000000e2', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d1', 'Chicken 65', 190, false, 2),
  ('a0000000-0000-0000-0000-0000000000e3', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d1', 'Paneer Tikka', 220, true, 3),
  ('a0000000-0000-0000-0000-0000000000e4', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d1', 'Fish Fry', 240, false, 4);
insert into public.qr_links (id, account_id, outlet_id, menu_id, code, label) values
  ('a0000000-0000-0000-0000-0000000000f1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000c1', 'aaaa1111', 'Table 1');
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', true);
insert into public.menus (id, account_id, outlet_id, slug, title) values
  ('b0000000-0000-0000-0000-0000000000c1', 'b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-0000000000b1', 'menu', 'Menu B');
insert into public.categories (id, account_id, menu_id, name) values
  ('b0000000-0000-0000-0000-0000000000d1', 'b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-0000000000c1', 'Starters');
insert into public.dishes (id, account_id, category_id, name, price, veg) values
  ('b0000000-0000-0000-0000-0000000000e1', 'b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-0000000000d1', 'Secret Soup', 300, true);
commit;

-- ---- Owner A cannot see or touch customer B ----------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

select t.eq((select count(*) from public.accounts), 1, 'owner A sees only their account');
select t.eq((select count(*) from public.memberships), 1, 'owner A sees only their membership');
select t.eq((select count(*) from public.dishes), 4, 'owner A sees only their dishes');
select t.eq((select count(*) from public.categories where account_id = 'b0000000-0000-0000-0000-00000000000b'), 0, 'owner A cannot read B categories');
select t.eq((select count(*) from public.menus where account_id = 'b0000000-0000-0000-0000-00000000000b'), 0, 'owner A cannot read B unpublished menu');
select t.eq((select count(*) from public.staff), 0, 'owner A cannot list staff');

do $$
declare n bigint;
begin
  update public.dishes set price = 1 where id = 'b0000000-0000-0000-0000-0000000000e1';
  get diagnostics n = row_count; perform t.eq(n, 0, 'owner A cannot update a B dish');
  delete from public.dishes where id = 'b0000000-0000-0000-0000-0000000000e1';
  get diagnostics n = row_count; perform t.eq(n, 0, 'owner A cannot delete a B dish');
  update public.accounts set plan_id = (select id from public.plans where code = 'premium'), status = 'active';
  get diagnostics n = row_count; perform t.eq(n, 0, 'owner A cannot change their own plan or status');
  update public.plans set monthly_price = 1;
  get diagnostics n = row_count; perform t.eq(n, 0, 'owner A cannot change plan prices');

  begin
    insert into public.dishes (account_id, category_id, name) values
      ('b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-0000000000d1', 'Planted');
    perform t.fail('owner A inserted a dish into B');
  exception when insufficient_privilege then null; end;
  begin  -- own account id, but a category that belongs to B
    insert into public.dishes (account_id, category_id, name) values
      ('a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-0000000000d1', 'Smuggled');
    perform t.fail('owner A attached a dish to a B category');
  exception when foreign_key_violation then null; end;
  begin
    update public.dishes set account_id = 'b0000000-0000-0000-0000-00000000000b' where id = 'a0000000-0000-0000-0000-0000000000e1';
    perform t.fail('owner A moved a dish into B');
  exception when insufficient_privilege or foreign_key_violation then null; end;
  begin
    insert into public.outlets (account_id, slug, name) values ('a0000000-0000-0000-0000-00000000000a', 'self-made', 'Self made');
    perform t.fail('owner A created an outlet without staff');
  exception when insufficient_privilege then null; end;
  begin
    insert into public.memberships (account_id, user_id) values ('b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-000000000001');
    perform t.fail('owner A joined account B');
  exception when insufficient_privilege then null; end;
  begin
    insert into public.sold_out (dish_id, account_id) values ('b0000000-0000-0000-0000-0000000000e1', 'b0000000-0000-0000-0000-00000000000b');
    perform t.fail('owner A marked a B dish sold out');
  exception when insufficient_privilege then null; end;
  begin
    perform public.publish_menu('b0000000-0000-0000-0000-0000000000c1');
    perform t.fail('owner A published a B menu');
  exception when insufficient_privilege then null; end;
  begin
    insert into public.menu_versions (account_id, menu_id, version, snapshot) values
      ('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000c1', 99, '{}');
    perform t.fail('owner A wrote a snapshot directly');
  exception when insufficient_privilege then null; end;
  begin
    insert into public.audit_log (action, entity) values ('FORGED', 'dishes');
    perform t.fail('owner A forged an audit entry');
  exception when insufficient_privilege then null; end;
end $$;
commit;

-- ---- Guests see nothing before publish ---------------------------------------
begin;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select t.eq((select count(*) from public.plans where is_placeholder), 3, 'guest sees three placeholder plans');
select t.eq((select count(*) from public.plans where (monthly_price, code) in ((499,'basic'),(999,'standard'),(1499,'premium'))), 3, 'placeholder plan prices');
select t.eq((select count(*) from public.plans where is_featured), 1, 'one featured plan');
select t.eq((select count(*) from public.guest_menus('restaurant-a')), 0, 'guest cannot see unpublished menus');
select t.eq((select (public.guest_menu('restaurant-a', 'menu') is null)::int), 1, 'guest sees no snapshot yet');
select t.eq((select count(*) from public.outlets), 3, 'guest can resolve outlet addresses');
do $$ begin
  -- The tables themselves: never, published or not (drafts of title, dates and hours live there).
  begin perform count(*) from public.menus; perform t.fail('guest read the menus table');
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.menu_versions; perform t.fail('guest read menu versions');
  exception when insufficient_privilege then null; end;
  begin perform public.guest_addresses(); perform t.fail('guest listed every address');
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.dishes; perform t.fail('guest read draft dishes');
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.accounts; perform t.fail('guest read accounts');
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.scan_daily; perform t.fail('guest read scan counts');
  exception when insufficient_privilege then null; end;
  begin update public.plans set monthly_price = 0; perform t.fail('guest changed plans');
  exception when insufficient_privilege then null; end;
  begin perform public.publish_menu('a0000000-0000-0000-0000-0000000000c1'); perform t.fail('guest published a menu');
  exception when insufficient_privilege then null; end;
end $$;
commit;

-- ---- Publish, edit, republish, roll back -------------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select public.publish_menu('a0000000-0000-0000-0000-0000000000c1');
update public.dishes set price = 175 where id = 'a0000000-0000-0000-0000-0000000000e1';   -- draft edit
update public.menus set title = 'Draft title', shown_from = '18:00', shown_until = '23:00' where id = 'a0000000-0000-0000-0000-0000000000c1';
update public.dishes set deleted_at = now() where id = 'a0000000-0000-0000-0000-0000000000e4';
insert into public.sold_out (dish_id, account_id) values ('a0000000-0000-0000-0000-0000000000e2', 'a0000000-0000-0000-0000-00000000000a');
commit;

begin;
set local role anon;
select t.eq((select (public.guest_menu('restaurant-a', 'menu') is not null)::int), 1, 'guest sees the live snapshot');
select t.eq((select count(*) from public.guest_menus('restaurant-a')), 1, 'guest sees only the published menu');
select t.eq((select count(*) from public.guest_menus('restaurant-a') where title = 'Menu A' and shown_from is null), 1, 'a draft title and hours stay hidden until Publish');
select t.eq((select jsonb_array_length(snapshot #> '{categories,0,dishes}') from (select public.guest_menu('restaurant-a', 'menu') -> 'snapshot' as snapshot) g), 4, 'snapshot keeps all four dishes');
select t.eq((select (snapshot #>> '{categories,0,dishes,0,price}')::numeric::bigint from (select public.guest_menu('restaurant-a', 'menu') -> 'snapshot' as snapshot) g), 150, 'draft price edit is not live before republish');
select t.eq((select count(*) from public.sold_out), 1, 'guest sees sold-out state immediately');
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select public.publish_menu('a0000000-0000-0000-0000-0000000000c1');
select t.eq((select count(*) from public.menu_versions), 2, 'owner keeps version history');
commit;

begin;
set local role anon;
select t.eq((select jsonb_array_length(snapshot #> '{categories,0,dishes}') from (select public.guest_menu('restaurant-a', 'menu') -> 'snapshot' as snapshot) g), 3, 'removed dish left the new snapshot');
select t.eq((select (snapshot #>> '{categories,0,dishes,0,price}')::numeric::bigint from (select public.guest_menu('restaurant-a', 'menu') -> 'snapshot' as snapshot) g), 175, 'new price is live after republish');
select t.eq((select count(*) from public.guest_menus('restaurant-a') where title = 'Draft title' and shown_from = '18:00' and shown_until = '23:00'), 1, 'title and hours go live with Publish');
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
update public.menus set published_version_id = (select id from public.menu_versions where version = 1 and menu_id = 'a0000000-0000-0000-0000-0000000000c1')
  where id = 'a0000000-0000-0000-0000-0000000000c1';
commit;
begin;
set local role anon;
select t.eq((select (snapshot #>> '{categories,0,dishes,0,price}')::numeric::bigint from (select public.guest_menu('restaurant-a', 'menu') -> 'snapshot' as snapshot) g), 150, 'rollback makes the earlier version live');
commit;

-- A menu cannot go live with another menu's snapshot.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-000000000001', true);
do $$ begin
  begin
    update public.menus set published_version_id = (select id from public.menu_versions where version = 1 and menu_id = 'a0000000-0000-0000-0000-0000000000c1')
      where id = 'b0000000-0000-0000-0000-0000000000c1';
    perform t.fail('menu B went live with a snapshot of menu A');
  exception when foreign_key_violation then null; end;
end $$;
commit;

-- ---- Scans --------------------------------------------------------------------
begin;
set local role anon;
select t.eq((select count(*) from public.record_scan('aaaa1111') where outlet_slug = 'restaurant-a' and menu_slug = 'menu'), 1, 'scan resolves to the outlet and menu');
select t.eq((select count(*) from public.record_scan('aaaa1111')), 1, 'second scan resolves');
select t.eq((select count(*) from public.record_scan('zzzz9999')), 0, 'unknown code resolves to nothing');
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select t.eq((select sum(scans) from public.scan_daily), 2, 'owner A sees two scans counted on one daily row');
select t.eq((select count(*) from public.scan_daily), 1, 'scans are stored per day, not per scan');
update public.qr_links set is_active = false where code = 'aaaa1111';
commit;
begin;
set local role anon;
select t.eq((select count(*) from public.record_scan('aaaa1111')), 0, 'inactive code resolves to nothing');
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', true);
select t.eq((select count(*) from public.scan_daily), 0, 'owner B cannot see A scan counts');
select t.eq((select count(*) from public.audit_log where account_id = 'a0000000-0000-0000-0000-00000000000a'), 0, 'owner B cannot read A history');
select t.eq((select count(*) from public.audit_log where account_id is distinct from 'b0000000-0000-0000-0000-00000000000b'), 0, 'owner B reads only their own history');
select t.eq((select count(*) from public.audit_log where entity = 'dishes' and action = 'INSERT'), 1, 'B dish creation was recorded');
commit;

-- ---- Staff manage everything, including plans ---------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-000000000001', true);
select t.eq((select count(*) from public.accounts), 2, 'staff see every account');
select t.eq((select count(*) from public.dishes), 5, 'staff see every dish, including removed ones');
update public.plans set monthly_price = 799, is_placeholder = false where code = 'basic';
update public.plans set is_active = false where code = 'premium';
select t.eq((select monthly_price::bigint from public.plans where code = 'basic'), 799, 'staff can update a plan price');
select t.eq((select count(*) from public.plans where code = 'basic' and updated_at >= created_at), 1, 'plan update is timestamped');
select t.eq((select count(*) from public.audit_log where entity = 'plans' and action = 'UPDATE' and actor = '50000000-0000-0000-0000-000000000001'), 2, 'plan edits are recorded with the editor');
do $$ begin
  begin
    delete from public.plans where code = 'basic';
    perform t.fail('a plan in use by an account was deleted');
  -- ON DELETE RESTRICT: some Postgres versions report restrict_violation, others foreign_key_violation.
  exception when foreign_key_violation or restrict_violation then null; end;
end $$;
commit;
begin;
set local role anon;
select t.eq((select count(*) from public.plans), 2, 'guest no longer sees the retired plan');
commit;

-- ---- Removing a customer removes their data but keeps the history -------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-000000000001', true);
delete from public.accounts where id = 'b0000000-0000-0000-0000-00000000000b';
select t.eq((select count(*) from public.dishes where account_id = 'b0000000-0000-0000-0000-00000000000b'), 0, 'B dishes are gone');
select t.eq((select count(*) from public.outlets), 1, 'only A outlet remains');
select t.eq((select count(*) from public.dishes), 4, 'A dishes are untouched');
select t.eq((select count(*) from public.audit_log where account_id = 'b0000000-0000-0000-0000-00000000000b' and action = 'DELETE' and entity = 'accounts'), 1, 'account removal stays in the history');
commit;

select 'ALL DATABASE TESTS PASSED' as result;
