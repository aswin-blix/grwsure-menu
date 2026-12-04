-- Temporary restaurants for tests/server-pages.mjs, removed again by the test.
-- "Test Bistro" is on Standard (feedback and guest list), "Plain Cafe" on Basic.
begin;
insert into public.accounts (id, name, plan_id, status) values
  ('7e570000-0000-4000-8000-00000000000a', 'Test Bistro', (select id from public.plans where code = 'standard'), 'active'),
  ('7e570000-0000-4000-8000-00000000000b', 'Plain Cafe', (select id from public.plans where code = 'basic'), 'active');
insert into public.outlets (id, account_id, slug, name, tagline, google_review_url) values
  ('7e570000-0000-4000-8000-0000000000a1', '7e570000-0000-4000-8000-00000000000a', 'test-bistro', 'Test Bistro', 'Small plates, big flavours', 'https://g.page/r/test-bistro/review'),
  ('7e570000-0000-4000-8000-0000000000b1', '7e570000-0000-4000-8000-00000000000b', 'plain-cafe', 'Plain Cafe', '', null);
insert into public.menus (id, account_id, outlet_id, slug, title, subtitle, settings) values
  ('7e570000-0000-4000-8000-0000000000c1', '7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000a1', 'menu', 'Test Bistro', 'Small plates', '{"offer":{"title":"Dosa duo","description":"Masala Dosa + Filter Coffee","price":100,"dish_ids":["7e570000-0000-4000-8000-0000000000e1","7e570000-0000-4000-8000-0000000000e5"]}}'),
  ('7e570000-0000-4000-8000-0000000000c2', '7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000a1', 'draft', 'Unpublished', '', '{}'),
  ('7e570000-0000-4000-8000-0000000000c3', '7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000a1', 'old-event', 'Last Year', '', '{}'),
  ('7e570000-0000-4000-8000-0000000000c4', '7e570000-0000-4000-8000-00000000000b', '7e570000-0000-4000-8000-0000000000b1', 'menu', 'Plain Cafe', '', '{}');
update public.menus set kind = 'event', theme = 'diwali', starts_on = '2020-10-01', ends_on = '2020-11-30' where slug = 'old-event' and outlet_id = '7e570000-0000-4000-8000-0000000000a1';
insert into public.categories (id, account_id, menu_id, name, sort_order) values
  ('7e570000-0000-4000-8000-0000000000d1', '7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000c1', 'Tiffin', 1),
  ('7e570000-0000-4000-8000-0000000000d2', '7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000c1', 'Drinks', 2),
  ('7e570000-0000-4000-8000-0000000000d3', '7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000c3', 'Sweets', 1),
  ('7e570000-0000-4000-8000-0000000000d4', '7e570000-0000-4000-8000-00000000000b', '7e570000-0000-4000-8000-0000000000c4', 'Snacks', 1);
-- Four dishes in one category: real menus are not limited to three.
insert into public.dishes (id, account_id, category_id, name, detail, price, veg, is_special, sort_order) values
  ('7e570000-0000-4000-8000-0000000000e1', '7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000d1', 'Masala Dosa', 'Crisp dosa, potato masala', 80, true, true, 1),
  ('7e570000-0000-4000-8000-0000000000e2', '7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000d1', 'Ghee Roast', 'Extra crisp', 95, true, false, 2),
  ('7e570000-0000-4000-8000-0000000000e3', '7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000d1', 'Egg Dosa', 'With pepper', 90, false, false, 3),
  ('7e570000-0000-4000-8000-0000000000e4', '7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000d1', 'Pongal', 'Ghee and pepper', 70, true, false, 4),
  ('7e570000-0000-4000-8000-0000000000e5', '7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000d2', 'Filter Coffee', '', 40, true, false, 1),
  ('7e570000-0000-4000-8000-0000000000e6', '7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000d3', 'Kaju Katli', '', 140, true, false, 1),
  ('7e570000-0000-4000-8000-0000000000e7', '7e570000-0000-4000-8000-00000000000b', '7e570000-0000-4000-8000-0000000000d4', 'Samosa', '', 30, true, false, 1);
-- Added after publishing below, so guests must not see it until the next publish.
insert into public.qr_links (account_id, outlet_id, menu_id, code, label) values
  ('7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000a1', '7e570000-0000-4000-8000-0000000000c1', 'testtable7', 'Table 7');
select app.publish_menu_unchecked('7e570000-0000-4000-8000-0000000000c1', null);
select app.publish_menu_unchecked('7e570000-0000-4000-8000-0000000000c3', null);
select app.publish_menu_unchecked('7e570000-0000-4000-8000-0000000000c4', null);
insert into public.dishes (account_id, category_id, name, price, sort_order) values
  ('7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000d1', 'Draft Only Dish', 10, 9);
insert into public.sold_out (dish_id, account_id) values
  ('7e570000-0000-4000-8000-0000000000e3', '7e570000-0000-4000-8000-00000000000a');
-- Three earlier ratings for Ghee Roast (5, 4, 3), so its average is shown.
insert into public.feedback (id, account_id, outlet_id, rating, client_hash, created_at) values
  ('7e570000-0000-4000-8000-0000000000f1', '7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000a1', 5, 'fixture-hash-000001', now() - interval '2 days'),
  ('7e570000-0000-4000-8000-0000000000f2', '7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000a1', 4, 'fixture-hash-000002', now() - interval '2 days'),
  ('7e570000-0000-4000-8000-0000000000f3', '7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-0000000000a1', 3, 'fixture-hash-000003', now() - interval '2 days');
insert into public.feedback_dishes (feedback_id, dish_id, account_id, rating) values
  ('7e570000-0000-4000-8000-0000000000f1', '7e570000-0000-4000-8000-0000000000e2', '7e570000-0000-4000-8000-00000000000a', 5),
  ('7e570000-0000-4000-8000-0000000000f2', '7e570000-0000-4000-8000-0000000000e2', '7e570000-0000-4000-8000-00000000000a', 4),
  ('7e570000-0000-4000-8000-0000000000f3', '7e570000-0000-4000-8000-0000000000e2', '7e570000-0000-4000-8000-00000000000a', 3);
commit;
