-- Menu tools for owners and billing controls for staff (6 December 2026).
--  * Billing is tracked by hand: staff record a "paid until" date and a note per customer.
--    Status "cancelled" takes a customer offline: guests see a "menu not available" page,
--    the data is kept, and staff can still delete the account for good.
--  * Dishes: sizes with their own prices (Half/Full), food labels (egg, Jain, spice level,
--    allergens) and Tamil, Malayalam and Hindi translations typed by the owner.
--  * Categories and menus: translations. Menus: optional daily hours (breakfast, dinner).
--  * Venues: a logo (stored with the dish photos) and a price note such as "Prices exclude GST".
--  * copy_menu(): a draft copy of a menu, in one step, for next year's festival or another venue.

-- ---------------------------------------------------------------------------
-- Accounts: billing and going offline
-- ---------------------------------------------------------------------------

alter table public.accounts drop constraint accounts_status_check;
alter table public.accounts add constraint accounts_status_check
  check (status in ('trial', 'active', 'suspended', 'cancelled'));
alter table public.accounts
  add column paid_until date,
  add column billing_note text not null default '' check (length(billing_note) <= 500);

-- Guests can see this account's menus. Suspended accounts stay online (with fewer
-- features); cancelled or removed accounts are offline.
create function app.account_online(p_account uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select a.status <> 'cancelled' and a.deleted_at is null
                   from public.accounts a where a.id = p_account), false);
$$;
revoke all on function app.account_online(uuid) from public;
grant execute on function app.account_online(uuid) to anon, authenticated, service_role;

-- Plan features need an account that is neither suspended nor cancelled.
create or replace function app.plan_allows(p_account uuid, p_feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case p_feature
      when 'feedback' then p.allows_feedback
      when 'guest_list' then p.allows_guest_list
      when 'monthly_report' then p.allows_monthly_report
    end
    from public.accounts a join public.plans p on p.id = a.plan_id
    where a.id = p_account and a.deleted_at is null and a.status not in ('suspended', 'cancelled')), false);
$$;

-- Guests read published menus only while the account is online. The team and staff
-- still see everything, so an offline customer can keep editing and come back.
drop policy menus_public_read on public.menus;
create policy menus_public_read on public.menus for select to anon, authenticated
  using ((deleted_at is null and published_version_id is not null and app.account_online(account_id))
         or app.can_edit(account_id));

drop policy menu_versions_read on public.menu_versions;
create policy menu_versions_read on public.menu_versions for select to anon, authenticated
  using (
    exists (select 1 from public.menus m
            where m.published_version_id = menu_versions.id and m.deleted_at is null
              and app.account_online(m.account_id))
    or app.can_edit(account_id));

-- What a guest-facing page may offer, now including whether the venue is online.
drop function public.outlet_features(text);
create function public.outlet_features(p_slug text)
returns table (feedback boolean, guest_list boolean, online boolean)
language sql stable security definer set search_path = '' as $$
  select app.plan_allows(o.account_id, 'feedback'), app.plan_allows(o.account_id, 'guest_list'),
         app.account_online(o.account_id)
  from public.outlets o where o.slug = p_slug and o.deleted_at is null;
$$;
revoke all on function public.outlet_features(text) from public;
grant execute on function public.outlet_features(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Translations: {"ta": {...}, "ml": {...}, "hi": {...}}, each a map of short texts.
-- ---------------------------------------------------------------------------

create function app.valid_translations(p jsonb, p_fields text[], p_max integer) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object'
    and not exists (
      select 1 from jsonb_each(p) l
      where l.key not in ('ta', 'ml', 'hi')
         or jsonb_typeof(l.value) <> 'object'
         or exists (select 1 from jsonb_each(l.value) f
                    where f.key <> all (p_fields)
                       or jsonb_typeof(f.value) <> 'string'
                       or length(f.value #>> '{}') > p_max));
$$;
revoke all on function app.valid_translations(jsonb, text[], integer) from public;
grant execute on function app.valid_translations(jsonb, text[], integer) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Dishes: sizes, labels, translations
-- ---------------------------------------------------------------------------

-- [{"label": "Half", "price": 180}, {"label": "Full", "price": 320}]; at most 6.
create function app.valid_dish_options(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) <= 6
    and not exists (
      select 1 from jsonb_array_elements(p) o
      where jsonb_typeof(o) <> 'object'
         or jsonb_typeof(o -> 'label') <> 'string'
         or length(trim(o ->> 'label')) not between 1 and 30
         or jsonb_typeof(o -> 'price') <> 'number'
         or (o ->> 'price')::numeric < 0
         or (o ->> 'price')::numeric > 1000000000);
$$;
revoke all on function app.valid_dish_options(jsonb) from public;
grant execute on function app.valid_dish_options(jsonb) to anon, authenticated, service_role;

alter table public.dishes
  add column options jsonb not null default '[]'::jsonb,
  add column tags text[] not null default '{}',
  add column translations jsonb not null default '{}'::jsonb;
alter table public.dishes
  add constraint dishes_options_valid check (app.valid_dish_options(options)),
  add constraint dishes_tags_valid check (
    tags <@ array['egg', 'jain', 'vegan', 'spicy', 'extra-spicy', 'nuts', 'dairy', 'gluten', 'seafood']::text[]),
  add constraint dishes_translations_valid check (app.valid_translations(translations, array['name', 'detail'], 240));

alter table public.categories
  add column translations jsonb not null default '{}'::jsonb
    constraint categories_translations_valid check (app.valid_translations(translations, array['name'], 60));

-- ---------------------------------------------------------------------------
-- Menus: daily hours and translations
-- ---------------------------------------------------------------------------

-- Both blank: all day. Otherwise shown from..until in the venue's time zone; until may be
-- past midnight (18:00 to 02:00). Like dates, hours only decide the venue's menu list.
alter table public.menus
  add column shown_from time,
  add column shown_until time,
  add column translations jsonb not null default '{}'::jsonb;
alter table public.menus
  add constraint menus_hours_pair check ((shown_from is null) = (shown_until is null)),
  add constraint menus_hours_differ check (shown_from is null or shown_from <> shown_until),
  add constraint menus_translations_valid check (app.valid_translations(translations, array['title', 'subtitle', 'intro'], 600));

-- ---------------------------------------------------------------------------
-- Venues: logo and price note
-- ---------------------------------------------------------------------------

update public.outlets set logo_path = null where logo_path = '';
alter table public.outlets
  add column price_note text not null default '' check (length(price_note) <= 200),
  add constraint outlets_logo_path_valid check (
    logo_path is null or coalesce(app.photo_account(logo_path) = account_id, false));

-- ---------------------------------------------------------------------------
-- Publishing now freezes sizes, labels and translations too.
-- ---------------------------------------------------------------------------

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
      'starts_on', m.starts_on, 'ends_on', m.ends_on, 'translations', m.translations),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'translations', c.translations,
        'dishes', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', d.id, 'name', d.name, 'detail', d.detail, 'price', d.price, 'veg', d.veg,
            'image_path', d.image_path, 'image_alt', d.image_alt, 'is_special', d.is_special,
            'options', d.options, 'tags', to_jsonb(d.tags), 'translations', d.translations)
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

-- ---------------------------------------------------------------------------
-- Copy a menu as a new draft, in the same venue or another venue of the same account.
-- Dates are left blank (a copied festival menu needs new ones); everything else is kept,
-- and the offer points at the copied dishes. Runs as the caller's permission check.
-- ---------------------------------------------------------------------------

create function public.copy_menu(p_menu uuid, p_outlet uuid, p_title text, p_slug text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  m public.menus;
  v_new uuid;
  v_category uuid;
  c record;
  v_ids jsonb := '{}'::jsonb;
  v_settings jsonb;
begin
  select * into m from public.menus where id = p_menu and deleted_at is null;
  if not found or not app.can_edit(m.account_id) then
    raise exception 'not allowed to copy this menu' using errcode = '42501';
  end if;
  if not exists (select 1 from public.outlets o
                 where o.id = p_outlet and o.account_id = m.account_id and o.deleted_at is null) then
    raise exception 'a menu can only be copied to a venue of the same account' using errcode = '42501';
  end if;
  if p_title is null or length(trim(p_title)) = 0 then
    raise exception 'please enter a title' using errcode = '22023';
  end if;

  insert into public.menus (account_id, outlet_id, slug, kind, theme, title, subtitle, intro, settings,
                            shown_from, shown_until, translations)
  values (m.account_id, p_outlet, p_slug, m.kind, m.theme, trim(p_title), m.subtitle, m.intro, m.settings,
          m.shown_from, m.shown_until, m.translations)
  returning id into v_new;

  for c in select * from public.categories where menu_id = m.id and deleted_at is null order by sort_order, name loop
    insert into public.categories (account_id, menu_id, name, sort_order, translations)
    values (m.account_id, v_new, c.name, c.sort_order, c.translations)
    returning id into v_category;
    with copied as (
      insert into public.dishes (account_id, category_id, name, detail, price, veg, image_path, image_alt,
                                 is_special, sort_order, options, tags, translations)
      select m.account_id, v_category, d.name, d.detail, d.price, d.veg, d.image_path, d.image_alt,
             d.is_special, d.sort_order, d.options, d.tags, d.translations
      from public.dishes d where d.category_id = c.id and d.deleted_at is null
      returning id, name
    )
    select v_ids || coalesce(jsonb_object_agg(d.id::text, copied.id::text), '{}'::jsonb) into v_ids
    from copied join public.dishes d on d.category_id = c.id and d.deleted_at is null and d.name = copied.name;
  end loop;

  -- The offer's dishes become the copies; dishes that were not copied drop out.
  v_settings := m.settings;
  if jsonb_typeof(v_settings -> 'offer') = 'object' and jsonb_typeof(v_settings #> '{offer,dish_ids}') = 'array' then
    v_settings := jsonb_set(v_settings, '{offer,dish_ids}', coalesce((
      select jsonb_agg(v_ids -> (x #>> '{}')) from jsonb_array_elements(v_settings #> '{offer,dish_ids}') x
      where v_ids ? (x #>> '{}')), '[]'::jsonb));
    update public.menus set settings = v_settings where id = v_new;
  end if;
  return v_new;
end;
$$;
revoke all on function public.copy_menu(uuid, uuid, text, text) from public, anon;
grant execute on function public.copy_menu(uuid, uuid, text, text) to authenticated, service_role;
