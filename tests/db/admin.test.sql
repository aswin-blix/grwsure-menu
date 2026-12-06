-- Rules the admin relies on (migration 20261205000000_admin.sql).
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
create function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'TEST FAILED: %', msg; end if; end $$;
-- Runs a statement and passes only if it fails with the given SQLSTATE.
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

-- Two customers set up by the database owner.
insert into public.accounts (id, name, plan_id) values
  ('a0000000-0000-0000-0000-00000000000a', 'Restaurant A', (select id from public.plans where code = 'standard')),
  ('b0000000-0000-0000-0000-00000000000b', 'Restaurant B', (select id from public.plans where code = 'basic'));
insert into public.memberships (account_id, user_id) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-000000000001');
insert into public.outlets (id, account_id, slug, name) values
  ('a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-00000000000a', 'outlet-a', 'Outlet A'),
  ('b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-00000000000b', 'outlet-b', 'Outlet B');
insert into public.menus (id, account_id, outlet_id, slug, title) values
  ('a0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 'menu', 'Menu A'),
  ('a0000000-0000-0000-0000-0000000000c2', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 'draft', 'Draft A');
insert into public.categories (id, account_id, menu_id, name, sort_order) values
  ('a0000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000c1', 'Starters', 1),
  ('a0000000-0000-0000-0000-0000000000d2', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000c1', 'Old specials', 2);
insert into public.dishes (id, account_id, category_id, name, price) values
  ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d1', 'Gobi 65', 150),
  ('a0000000-0000-0000-0000-0000000000e2', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d2', 'Old dish', 90);
select app.publish_menu_unchecked('a0000000-0000-0000-0000-0000000000c1', null);
insert into public.qr_links (id, account_id, outlet_id, menu_id, code) values
  ('a0000000-0000-0000-0000-0000000000f1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000c1', 'atable01');
insert into public.scan_daily (qr_link_id, account_id, day, scans) values
  ('a0000000-0000-0000-0000-0000000000f1', 'a0000000-0000-0000-0000-00000000000a', current_date, 4),
  ('a0000000-0000-0000-0000-0000000000f1', 'a0000000-0000-0000-0000-00000000000a', current_date - 60, 6);

-- ---- Owner A: venue details yes, address and demo flag no --------------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
update public.outlets set name = 'Outlet A Renamed', tagline = 'Since 1990', google_review_url = 'https://g.page/r/example'
  where id = 'a0000000-0000-0000-0000-0000000000a1';
select t.eq((select count(*) from public.outlets where name = 'Outlet A Renamed'), 1, 'owner can edit venue details');
select t.refused($$update public.outlets set slug = 'outlet-a-new' where id = 'a0000000-0000-0000-0000-0000000000a1'$$, '42501', 'owner cannot change the venue web address');
select t.refused($$update public.outlets set is_demo = true where id = 'a0000000-0000-0000-0000-0000000000a1'$$, '42501', 'owner cannot mark the venue as demo');
select t.refused($$update public.outlets set deleted_at = now() where id = 'a0000000-0000-0000-0000-0000000000a1'$$, '42501', 'owner cannot remove or restore a venue');
select t.refused($$update public.outlets set timezone = 'Not/AZone' where id = 'a0000000-0000-0000-0000-0000000000a1'$$, '42501', 'owner cannot change the venue time zone');
select t.refused($$update public.outlets set currency = 'USD' where id = 'a0000000-0000-0000-0000-0000000000a1'$$, '42501', 'owner cannot change the venue currency');
select t.refused($$update public.outlets set google_review_url = 'http://insecure.example' where id = 'a0000000-0000-0000-0000-0000000000a1'$$, '23514', 'review link must be https');
-- Moving a menu to another venue or account is refused, even within reach.
select t.refused($$update public.menus set account_id = 'b0000000-0000-0000-0000-00000000000b' where id = 'a0000000-0000-0000-0000-0000000000c1'$$, '42501', 'menu cannot move account');
-- A published menu keeps its address; a never-published draft can be renamed.
select t.refused($$update public.menus set slug = 'new-menu' where id = 'a0000000-0000-0000-0000-0000000000c1'$$, '42501', 'published menu keeps its address');
update public.menus set slug = 'lunch' where id = 'a0000000-0000-0000-0000-0000000000c2';
select t.eq((select count(*) from public.menus where slug = 'lunch'), 1, 'draft menu address can change');

-- Archive a category: it leaves the next published version, its dish history stays.
update public.categories set deleted_at = now() where id = 'a0000000-0000-0000-0000-0000000000d2';
insert into public.categories (account_id, menu_id, name, sort_order) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000c1', 'Old specials', 3);
select t.eq((select count(*) from public.categories where name = 'Old specials'), 2, 'archived category name can be reused');
select public.publish_menu('a0000000-0000-0000-0000-0000000000c1');
select t.eq((select jsonb_array_length(v.snapshot -> 'categories') from public.menu_versions v
             join public.menus m on m.published_version_id = v.id where m.id = 'a0000000-0000-0000-0000-0000000000c1'), 2,
            'archived category is not published');
select t.ok(not exists (select 1 from public.menu_versions v join public.menus m on m.published_version_id = v.id,
              jsonb_array_elements(v.snapshot -> 'categories') c
              where m.id = 'a0000000-0000-0000-0000-0000000000c1' and c ->> 'id' = 'a0000000-0000-0000-0000-0000000000d2'),
            'archived category id is absent from the live menu');
select t.eq((select count(*) from public.dishes where id = 'a0000000-0000-0000-0000-0000000000e2'), 1, 'archived category keeps its dishes');

-- Roll back: point the live menu at an earlier version of itself.
update public.menus set published_version_id = (select id from public.menu_versions where menu_id = 'a0000000-0000-0000-0000-0000000000c1' and version = 1)
  where id = 'a0000000-0000-0000-0000-0000000000c1';
select t.eq((select v.version from public.menus m join public.menu_versions v on v.id = m.published_version_id where m.id = 'a0000000-0000-0000-0000-0000000000c1'), 1, 'owner can make an earlier version live');

-- Scan totals: all time and last 30 days.
select t.eq((select total from public.qr_scan_totals('a0000000-0000-0000-0000-00000000000a')), 10, 'scan total');
select t.eq((select last_30_days from public.qr_scan_totals('a0000000-0000-0000-0000-00000000000a')), 4, 'scans in the last 30 days');
select t.eq((select count(*) from public.qr_scan_totals('b0000000-0000-0000-0000-00000000000b')), 0, 'no totals for another account');
commit;

-- ---- Owner B cannot see or touch A ------------------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', true);
select t.eq((select count(*) from public.qr_scan_totals('a0000000-0000-0000-0000-00000000000a')), 0, 'B gets no totals for A');
select t.eq((select count(*) from public.qr_links), 0, 'B cannot list A QR codes, even active ones');
update public.outlets set name = 'Hijacked' where id = 'a0000000-0000-0000-0000-0000000000a1';
select t.eq((select count(*) from public.outlets where name = 'Hijacked'), 0, 'B cannot rename A');
update public.menus set title = 'Hijacked' where id = 'a0000000-0000-0000-0000-0000000000c2';
select t.eq((select count(*) from public.menu_versions), 0, 'B reads none of A''s versions (guests read published menus through guest_menu)');
select t.eq((select count(*) from public.menus), 0, 'nor A''s menus');
commit;

-- ---- Staff can change a venue address and demo flag -------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-000000000001', true);
update public.outlets set slug = 'outlet-a-moved', is_demo = false where id = 'a0000000-0000-0000-0000-0000000000a1';
select t.eq((select count(*) from public.outlets where slug = 'outlet-a-moved'), 1, 'staff can change a venue address');
select t.eq((select count(*) from public.menus where title = 'Hijacked'), 0, 'B could not rename A menu');
update public.menus set slug = 'main-menu' where id = 'a0000000-0000-0000-0000-0000000000c1';
select t.eq((select count(*) from public.menus where slug = 'main-menu'), 1, 'staff can change a published menu address');
select t.refused($$update public.outlets set account_id = 'b0000000-0000-0000-0000-00000000000b' where id = 'a0000000-0000-0000-0000-0000000000a1'$$, '42501', 'not even staff move a venue between accounts from the admin');
commit;

-- A menu version from another menu cannot be made live (owner of both = staff).
do $$ begin
  begin
    update public.menus set published_version_id = (select id from public.menu_versions where menu_id = 'a0000000-0000-0000-0000-0000000000c1' limit 1)
      where id = 'a0000000-0000-0000-0000-0000000000c2';
    perform t.fail('a version of another menu was accepted');
  exception when foreign_key_violation then null; end;
end $$;

-- Guests cannot list QR codes; scanning still works through record_scan().
begin;
set local role anon;
select t.refused($$select count(*) from public.qr_links$$, '42501', 'guests cannot read QR codes');
select t.eq((select count(*) from public.record_scan('atable01')), 1, 'scanning still resolves the code');
commit;

-- ---- Dish photos ---------------------------------------------------------------
select t.ok((select public and file_size_limit = 2097152 from storage.buckets where id = 'dish-photos'), 'public photo bucket with a 2 MB limit');
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
insert into storage.objects (bucket_id, name) values
  ('dish-photos', 'a0000000-0000-0000-0000-00000000000a/a0000000-0000-0000-0000-0000000000e1/gobi.webp');
update public.dishes set image_path = 'a0000000-0000-0000-0000-00000000000a/a0000000-0000-0000-0000-0000000000e1/gobi.webp', image_alt = 'Gobi 65 on a banana leaf'
  where id = 'a0000000-0000-0000-0000-0000000000e1';
select t.eq((select count(*) from public.dishes where image_path like 'a0000000-%/gobi.webp'), 1, 'owner can attach their own photo');
select t.refused($$insert into storage.objects (bucket_id, name) values ('dish-photos', 'b0000000-0000-0000-0000-00000000000b/a0000000-0000-0000-0000-0000000000e1/x.webp')$$, '42501', 'owner cannot upload into another account folder');
select t.refused($$insert into storage.objects (bucket_id, name) values ('dish-photos', 'loose-file.webp')$$, '42501', 'files must sit in an account folder');
select t.refused($$update public.dishes set image_path = 'b0000000-0000-0000-0000-00000000000b/b0000000-0000-0000-0000-0000000000e9/x.webp' where id = 'a0000000-0000-0000-0000-0000000000e1'$$, '23514', 'a dish cannot show another account photo');
select t.refused($$update public.dishes set image_path = 'https://evil.example/x.png' where id = 'a0000000-0000-0000-0000-0000000000e1'$$, '23514', 'a dish cannot point at another website');
update public.dishes set image_path = '/images/menu/paneer-tikka.webp' where id = 'a0000000-0000-0000-0000-0000000000e2';
select t.eq((select count(*) from public.dishes where image_path = '/images/menu/paneer-tikka.webp'), 1, 'demo site images are still allowed');
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', true);
select t.eq((select count(*) from storage.objects), 0, 'B cannot list A photo files');
delete from storage.objects;
commit;
select t.eq((select count(*) from storage.objects), 1, 'B could not delete A photo files');

-- Email lookup is for the website server only.
select t.ok(public.user_id_by_email(' Owner-A@Example.test ') = 'a0000000-0000-0000-0000-000000000001', 'email lookup ignores case and spaces');
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-000000000001', true);
select t.refused($$select public.user_id_by_email('owner-a@example.test')$$, '42501', 'signed-in users cannot look up emails, not even staff');
commit;

select 'ALL DATABASE TESTS PASSED' as result;
