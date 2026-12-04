-- Rules the admin relies on, enforced in the database so they hold for any client.
--  * Owners cannot move a venue or menu to another account, or change a venue's web address,
--    currency, time zone, demo flag or removal. Staff can; the website server (secret key) can.
--  * A menu's web address is fixed once it has been published, except by staff.
--  * Categories are archived rather than deleted, so guest ratings of their dishes and the
--    monthly report keep their history. Archived categories leave the published menu.

-- ---------------------------------------------------------------------------
-- Guards. Not security definer: current_user is the caller's role, so the website
-- server (service_role) and migrations (postgres) pass, signed-in users are checked.
-- ---------------------------------------------------------------------------

create function app.signed_in_non_staff() returns boolean
language sql stable set search_path = '' as $$
  select current_user in ('authenticated', 'anon') and not app.is_staff();
$$;

create function app.guard_outlet() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.account_id is distinct from old.account_id and current_user in ('authenticated', 'anon') then
    raise exception 'a venue cannot move to another account' using errcode = '42501';
  end if;
  if app.signed_in_non_staff() and (new.slug is distinct from old.slug or new.is_demo is distinct from old.is_demo
     or new.deleted_at is distinct from old.deleted_at or new.currency is distinct from old.currency
     or new.timezone is distinct from old.timezone) then
    raise exception 'only GRWSURE staff can change a venue''s web address, currency, time zone, demo flag or removal' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger guard before update on public.outlets for each row execute function app.guard_outlet();

create function app.guard_menu() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.account_id is distinct from old.account_id or new.outlet_id is distinct from old.outlet_id) then
    raise exception 'a menu cannot move to another venue' using errcode = '42501';
  end if;
  if new.slug is distinct from old.slug and app.signed_in_non_staff()
     and exists (select 1 from public.menu_versions v where v.menu_id = old.id) then
    raise exception 'a published menu keeps its web address' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger guard before update on public.menus for each row execute function app.guard_menu();

revoke all on function app.signed_in_non_staff(), app.guard_outlet(), app.guard_menu() from public;
grant execute on function app.signed_in_non_staff() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Archived categories
-- ---------------------------------------------------------------------------

alter table public.categories add column deleted_at timestamptz;
alter table public.categories drop constraint categories_menu_id_name_key;
create unique index categories_menu_name_live on public.categories (menu_id, name) where deleted_at is null;
create index categories_menu_idx on public.categories (menu_id);

create or replace function app.publish_menu_unchecked(p_menu uuid, p_actor uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  m public.menus;
  v_id uuid;
  v_number integer;
  v_snapshot jsonb;
begin
  select * into m from public.menus where id = p_menu and deleted_at is null for update;
  if not found then
    raise exception 'menu not found' using errcode = 'P0002';
  end if;

  select jsonb_build_object(
    'menu', jsonb_build_object(
      'slug', m.slug, 'kind', m.kind, 'theme', m.theme, 'title', m.title,
      'subtitle', m.subtitle, 'intro', m.intro, 'settings', m.settings,
      'starts_on', m.starts_on, 'ends_on', m.ends_on),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name,
        'dishes', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', d.id, 'name', d.name, 'detail', d.detail, 'price', d.price, 'veg', d.veg,
            'image_path', d.image_path, 'image_alt', d.image_alt, 'is_special', d.is_special)
            order by d.sort_order, d.name)
          from public.dishes d
          where d.category_id = c.id and d.deleted_at is null), '[]'::jsonb))
        order by c.sort_order, c.name)
      from public.categories c
      where c.menu_id = m.id and c.deleted_at is null), '[]'::jsonb))
  into v_snapshot;

  select coalesce(max(version), 0) + 1 into v_number from public.menu_versions where menu_id = m.id;

  insert into public.menu_versions (account_id, menu_id, version, snapshot, published_by)
  values (m.account_id, m.id, v_number, v_snapshot, p_actor)
  returning id into v_id;

  update public.menus set published_version_id = v_id where id = m.id;
  return v_id;
end;
$$;
revoke all on function app.publish_menu_unchecked(uuid, uuid) from public, anon, authenticated;
grant execute on function app.publish_menu_unchecked(uuid, uuid) to service_role;

-- Scan totals per code for the admin's QR list, without sending every daily row.
create function public.qr_scan_totals(p_account uuid)
returns table (qr_link_id uuid, total bigint, last_30_days bigint)
language sql stable security definer set search_path = '' as $$
  select s.qr_link_id, sum(s.scans), sum(s.scans) filter (where s.day > current_date - 30)
  from public.scan_daily s
  where s.account_id = p_account and app.can_edit(p_account)
  group by s.qr_link_id;
$$;
revoke all on function public.qr_scan_totals(uuid) from public, anon;
grant execute on function public.qr_scan_totals(uuid) to authenticated, service_role;

-- The admin's invite flow needs the login id behind an email address that already exists.
-- Website server only (secret key); signed-in users cannot look up other people.
create function public.user_id_by_email(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1;
$$;
revoke all on function public.user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.user_id_by_email(text) to service_role;

-- QR codes were readable by anyone while active. Guests never need that: scanning goes
-- through record_scan() (security definer). Only the account's team and staff read them.
drop policy qr_links_public_read on public.qr_links;
create policy qr_links_member_read on public.qr_links for select to authenticated using (app.can_edit(account_id));
revoke select on public.qr_links from anon;
