-- Feedback, guest list, ratings and plan limits. Any failure raises and stops psql.
-- Account A is on Standard (feedback and guest list), account B on Basic (neither).
\set ON_ERROR_STOP on

create schema t;
create function t.fail(msg text) returns void language plpgsql as $$
begin raise exception 'TEST FAILED: %', msg; end $$;
create function t.eq(actual bigint, expected bigint, msg text) returns void language plpgsql as $$
begin if actual is distinct from expected then
  raise exception 'TEST FAILED: % (expected %, got %)', msg, expected, actual; end if; end $$;
create function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'TEST FAILED: %', msg; end if; end $$;
grant usage on schema t to anon, authenticated, service_role;
grant execute on all functions in schema t to anon, authenticated, service_role;

-- ---- Plan limits as seeded ---------------------------------------------------
select t.ok((select allows_feedback and allows_guest_list and not allows_monthly_report from public.plans where code = 'standard'), 'standard: feedback and guest list, no report');
select t.ok((select not allows_feedback and not allows_guest_list from public.plans where code = 'basic'), 'basic: no feedback or guest list');
select t.ok((select allows_feedback and allows_guest_list and allows_monthly_report from public.plans where code = 'premium'), 'premium: everything');
select t.eq((select count(*) from public.plans where team_changes_per_month = 10), 3, 'every plan keeps 10 team changes a month');
select t.eq((select count(*) from public.plans p, jsonb_array_elements_text(p.features) f where f ilike '%whatsapp%' and f not ilike '%coming soon%'), 0, 'WhatsApp features are marked coming soon');
select t.eq((select count(*) from public.plans where is_placeholder), 3, 'plans are still placeholders');

-- ---- Setup as staff ------------------------------------------------------------
insert into auth.users (id) values
  ('50000000-0000-0000-0000-000000000001'), ('a0000000-0000-0000-0000-000000000001'), ('b0000000-0000-0000-0000-000000000001');
insert into public.staff (user_id) values ('50000000-0000-0000-0000-000000000001');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-000000000001', true);
insert into public.accounts (id, name, plan_id) values
  ('a0000000-0000-0000-0000-00000000000a', 'A', (select id from public.plans where code = 'standard')),
  ('b0000000-0000-0000-0000-00000000000b', 'B', (select id from public.plans where code = 'basic'));
insert into public.memberships (account_id, user_id) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-000000000001');
insert into public.outlets (id, account_id, slug, name, google_review_url) values
  ('a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-00000000000a', 'outlet-a', 'A', 'https://g.page/r/example/review'),
  ('b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-00000000000b', 'outlet-b', 'B', null);
insert into public.menus (id, account_id, outlet_id, slug, title) values
  ('a0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 'menu', 'Menu A'),
  ('b0000000-0000-0000-0000-0000000000c1', 'b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-0000000000b1', 'menu', 'Menu B');
insert into public.categories (id, account_id, menu_id, name) values
  ('a0000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000c1', 'Mains'),
  ('b0000000-0000-0000-0000-0000000000d1', 'b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-0000000000c1', 'Mains');
insert into public.dishes (id, account_id, category_id, name, price) values
  ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d1', 'Dosa', 90),
  ('a0000000-0000-0000-0000-0000000000e2', 'a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000d1', 'Idli', 60),
  ('b0000000-0000-0000-0000-0000000000e1', 'b0000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-0000000000d1', 'Soup', 80);
insert into public.qr_links (account_id, outlet_id, menu_id, code, label) values
  ('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000c1', 'atable05', 'Table 5');
select public.publish_menu('a0000000-0000-0000-0000-0000000000c1');
select public.publish_menu('b0000000-0000-0000-0000-0000000000c1');
do $$ begin
  begin
    insert into public.outlets (account_id, slug, name) values ('a0000000-0000-0000-0000-00000000000a', 'auth', 'Reserved');
    perform t.fail('reserved slug auth was accepted');
  exception when check_violation then null; end;
  begin
    update public.outlets set google_review_url = 'javascript:alert(1)' where slug = 'outlet-a';
    perform t.fail('a non-https review link was accepted');
  exception when check_violation then null; end;
end $$;
commit;

-- ---- Only the website server may submit feedback --------------------------------
begin;
set local role anon;
do $$ begin
  begin
    perform public.submit_feedback('outlet-a', 'menu', null, 5, 'hi', null, null, null, null, 'hash-guest-0000001');
    perform t.fail('a guest called submit_feedback directly');
  exception when insufficient_privilege then null; end;
  begin
    perform app.publish_menu_unchecked('a0000000-0000-0000-0000-0000000000c1', null);
    perform t.fail('a guest published through the private function');
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.feedback; perform t.fail('guest read feedback');
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.guest_contacts; perform t.fail('guest read the guest list');
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.message_log; perform t.fail('guest read the message log');
  exception when insufficient_privilege then null; end;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
do $$ begin
  begin
    perform public.submit_feedback('outlet-a', 'menu', null, 5, 'self review', null, null, null, null, 'hash-owner-000001');
    perform t.fail('an owner called submit_feedback directly');
  exception when insufficient_privilege then null; end;
  begin
    insert into public.feedback (account_id, outlet_id, rating, client_hash) values
      ('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a1', 5, 'hash-owner-000001');
    perform t.fail('an owner inserted feedback directly');
  exception when insufficient_privilege then null; end;
  begin
    perform app.publish_menu_unchecked('b0000000-0000-0000-0000-0000000000c1', null);
    perform t.fail('owner A published B through the private function');
  exception when insufficient_privilege then null; end;
end $$;
commit;

-- ---- Guest-facing feature flags ------------------------------------------------------
begin;
set local role anon;
select t.ok((select feedback and guest_list from public.outlet_features('outlet-a')), 'A offers feedback and the guest list');
select t.ok((select not feedback and not guest_list from public.outlet_features('outlet-b')), 'B offers neither');
select t.eq((select count(*) from public.outlet_features('nowhere')), 0, 'unknown outlet has no features');
commit;

-- ---- Submitting, as the website server ------------------------------------------
begin;
set local role service_role;
select t.ok(public.submit_feedback('outlet-a', 'menu', 'atable05', 5, '  Lovely dosa  ',
  '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","rating":5},
    {"dish_id":"b0000000-0000-0000-0000-0000000000e1","rating":1},
    {"dish_id":"a0000000-0000-0000-0000-0000000000e2","rating":9}]',
  'Priya', '+919876543210', 'I agree to be contacted by A.', 'hash-guest-0000001') is not null, 'feedback saved');
select t.eq((select count(*) from public.feedback where comment = 'Lovely dosa' and qr_link_id is not null and menu_id is not null), 1, 'comment trimmed, table and menu recorded');
select t.eq((select count(*) from public.feedback_dishes), 1, 'only valid ratings of A dishes were kept');
select t.eq((select count(*) from public.guest_contacts where phone = '+919876543210' and name = 'Priya'), 1, 'opted-in contact saved');

-- Same guest again: still one contact, consent refreshed, name kept when left blank.
select t.ok((public.submit_feedback('outlet-a', 'menu', null, 4, '', null, '', '+919876543210', 'I agree again.', 'hash-guest-0000001') ->> 'opt_out_token')::uuid = (select opt_out_token from public.guest_contacts), 'the guest gets their opt-out token back');
select t.ok((public.submit_feedback('outlet-a', 'menu', null, 4, '', null, null, null, null, 'hash-guest-0000005') ->> 'opt_out_token') is null, 'no token without contact details');
select t.eq((select count(*) from public.guest_contacts), 1, 'a returning phone number is not duplicated');
select t.eq((select count(*) from public.guest_contacts where name = 'Priya' and consent_text = 'I agree again.'), 1, 'consent refreshed, name kept');

do $$ begin
  begin
    perform public.submit_feedback('outlet-a', 'menu', null, 5, '', null, 'X', '+919800000000', '', 'hash-guest-0000002');
    perform t.fail('contact saved without consent');
  exception when invalid_parameter_value then null; end;
  begin
    perform public.submit_feedback('outlet-a', 'menu', null, 5, '', null, 'X', '98765', 'I agree.', 'hash-guest-0000002');
    perform t.fail('malformed phone number accepted');
  exception when check_violation then null; end;
  begin
    perform public.submit_feedback('outlet-a', 'menu', null, 6, '', null, null, null, null, 'hash-guest-0000002');
    perform t.fail('rating 6 accepted');
  exception when invalid_parameter_value then null; end;
  begin
    perform public.submit_feedback('outlet-a', 'menu', null, 5, '', null, null, null, null, 'short');
    perform t.fail('missing client hash accepted');
  exception when invalid_parameter_value then null; end;
  begin
    perform public.submit_feedback('nowhere', 'menu', null, 5, '', null, null, null, null, 'hash-guest-0000002');
    perform t.fail('feedback for an unknown restaurant accepted');
  exception when no_data_found then null; end;
  begin
    perform public.submit_feedback('outlet-b', 'menu', null, 5, '', null, null, null, null, 'hash-guest-0000002');
    perform t.fail('feedback accepted on the Basic plan');
  exception when insufficient_privilege then null; end;
  -- Two saved for this guest in the last hour; the third is allowed, the fourth is not.
  perform public.submit_feedback('outlet-a', 'menu', null, 3, '', null, null, null, null, 'hash-guest-0000001');
  begin
    perform public.submit_feedback('outlet-a', 'menu', null, 3, '', null, null, null, null, 'hash-guest-0000001');
    perform t.fail('rate limit did not stop a fourth submission in an hour');
  exception when program_limit_exceeded then null; end;
end $$;
-- A different guest is not affected by someone else's limit.
select t.ok(public.submit_feedback('outlet-a', 'menu', null, 4, '', '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","rating":4}]', null, null, null, 'hash-guest-0000003') is not null, 'other guests can still submit');
commit;

-- ---- Ratings guests see -----------------------------------------------------------
begin;
set local role anon;
select t.eq((select count(*) from public.menu_dish_ratings('a0000000-0000-0000-0000-0000000000c1')), 0, 'two ratings are not shown yet');
commit;
begin;
set local role service_role;
select public.submit_feedback('outlet-a', 'menu', null, 5, '', '[{"dish_id":"a0000000-0000-0000-0000-0000000000e1","rating":3}]', null, null, null, 'hash-guest-0000004');
commit;
begin;
set local role anon;
select t.eq((select ratings from public.menu_dish_ratings('a0000000-0000-0000-0000-0000000000c1') where dish_id = 'a0000000-0000-0000-0000-0000000000e1'), 3, 'third rating makes it visible');
select t.ok((select average = 4.0 from public.menu_dish_ratings('a0000000-0000-0000-0000-0000000000c1')), 'average of 5, 4 and 3 is 4.0');
commit;

-- ---- Owner A manages feedback; owner B sees nothing of A -----------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select t.eq((select count(*) from public.feedback), 6, 'owner A sees all six feedback entries');
select t.eq((select count(*) from public.guest_contacts), 1, 'owner A sees their guest list');
update public.feedback set is_hidden = true where comment = 'Lovely dosa';
do $$ begin
  begin
    update public.feedback set rating = 5 where rating = 3;
    perform t.fail('an owner changed a guest rating');
  exception when insufficient_privilege then null; end;
  begin
    update public.guest_contacts set phone = '+910000000000';
    perform t.fail('an owner changed a guest phone number');
  exception when insufficient_privilege then null; end;
  begin
    perform public.monthly_dish_report('a0000000-0000-0000-0000-00000000000a', current_date);
    perform t.fail('Standard plan got the Premium report');
  exception when insufficient_privilege then null; end;
end $$;
commit;

begin;
set local role anon;
select t.eq((select count(*) from public.menu_dish_ratings('a0000000-0000-0000-0000-0000000000c1')), 0, 'hidden feedback no longer counts');
-- Opt-out link works once the guest has the token; an unknown token changes nothing.
do $$ begin
  begin perform opt_out_token from public.guest_contacts; perform t.fail('guest read opt-out tokens');
  exception when insufficient_privilege then null; end;
end $$;
commit;
select t.ok(public.opt_out((select opt_out_token from public.guest_contacts limit 1)), 'opt-out by token');
select t.ok(public.opt_out(gen_random_uuid()) is null, 'unknown token changes nothing');
select t.eq((select count(*) from public.guest_contacts where unsubscribed_at is not null), 1, 'guest is unsubscribed');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', true);
select t.eq((select count(*) from public.feedback), 0, 'owner B sees no A feedback');
select t.eq((select count(*) from public.feedback_dishes), 0, 'owner B sees no A dish ratings');
select t.eq((select count(*) from public.guest_contacts), 0, 'owner B sees no A guests');
do $$ declare n bigint; begin
  delete from public.guest_contacts; get diagnostics n = row_count; perform t.eq(n, 0, 'owner B cannot delete A guests');
  update public.feedback set is_hidden = true; get diagnostics n = row_count; perform t.eq(n, 0, 'owner B cannot hide A feedback');
  begin
    perform public.monthly_dish_report('a0000000-0000-0000-0000-00000000000a', current_date);
    perform t.fail('owner B read the A report');
  exception when insufficient_privilege then null; end;
end $$;
commit;

-- ---- Plan changes switch features on and off ------------------------------------------
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-000000000001', true);
update public.accounts set plan_id = (select id from public.plans where code = 'premium') where id = 'a0000000-0000-0000-0000-00000000000a';
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select t.eq((select count(*) from public.monthly_dish_report('a0000000-0000-0000-0000-00000000000a', current_date)), 1, 'Premium owner gets the report');
select t.ok((select average = 3.5 from public.monthly_dish_report('a0000000-0000-0000-0000-00000000000a', current_date)), 'report excludes hidden feedback');
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-000000000001', true);
update public.accounts set plan_id = (select id from public.plans where code = 'basic') where id = 'a0000000-0000-0000-0000-00000000000a';
select t.eq((select count(*) from public.guest_contacts), 1, 'staff still see the list after a downgrade');
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select t.eq((select count(*) from public.guest_contacts), 0, 'Basic owner no longer sees the guest list');
commit;
begin;
set local role anon;
select t.eq((select count(*) from public.menu_dish_ratings('a0000000-0000-0000-0000-0000000000c1')), 0, 'no ratings shown on Basic');
commit;
begin;
set local role service_role;
do $$ begin
  begin
    perform public.submit_feedback('outlet-a', 'menu', null, 5, '', null, null, null, null, 'hash-guest-0000009');
    perform t.fail('feedback accepted after downgrade to Basic');
  exception when insufficient_privilege then null; end;
end $$;
commit;

select 'ALL DATABASE TESTS PASSED' as result;
