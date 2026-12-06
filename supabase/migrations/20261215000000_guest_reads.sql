-- Guests read only what was published. Owner go-ahead (6 December 2026, backlog items 10 and 11).
--
-- Until now guests (the anon role) could select the menus table itself for published menus, so
-- edits not yet published to a menu's title, intro, settings, dates and daily hours were
-- readable through the API before Publish, and the venue's list of menus showed draft titles
-- and dates. Guests now read through two functions that return only the published snapshot;
-- 20261218000000 then makes the menus and menu_versions tables the team's alone.
--
-- Also: a list of every venue and published menu address, for the website's Proxy to answer
-- unknown addresses with a real 404 before the page starts (service role only).

-- ---- The snapshot carries the daily hours too ---------------------------------------------------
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
      'starts_on', m.starts_on, 'ends_on', m.ends_on, 'translations', m.translations,
      'shown_from', m.shown_from, 'shown_until', m.shown_until),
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

-- Versions published before this carry no hours; guests have been shown the menu's current
-- hours, so those are written into them (keys only added where missing).
update public.menu_versions v
  set snapshot = jsonb_set(jsonb_set(v.snapshot, '{menu,shown_from}', coalesce(to_jsonb(m.shown_from), 'null'::jsonb)),
                           '{menu,shown_until}', coalesce(to_jsonb(m.shown_until), 'null'::jsonb))
  from public.menus m
  where m.id = v.menu_id and not (v.snapshot -> 'menu' ? 'shown_from');

-- ---- What guests read ---------------------------------------------------------------------------
-- A venue's published menus, as published: for the list of menus. Nothing while the account is
-- offline (the page shows "not available").
create function public.guest_menus(p_outlet_slug text)
returns table (slug text, kind text, theme text, title text, subtitle text, starts_on date, ends_on date, shown_from time, shown_until time)
language sql stable security definer set search_path = '' as $$
  select m.slug, s->>'kind', s->>'theme', s->>'title', coalesce(s->>'subtitle', ''),
    (s->>'starts_on')::date, (s->>'ends_on')::date, (s->>'shown_from')::time, (s->>'shown_until')::time
  from public.outlets o
  join public.menus m on m.outlet_id = o.id and m.deleted_at is null
  join public.menu_versions v on v.id = m.published_version_id
  cross join lateral (select v.snapshot -> 'menu' as s) snap
  where o.slug = p_outlet_slug and o.deleted_at is null and app.account_online(o.account_id)
  order by s->>'kind' desc, (s->>'starts_on')::date nulls first, s->>'title';
$$;

-- One published menu: its id (for ratings and orders) and snapshot, or nothing.
create function public.guest_menu(p_outlet_slug text, p_menu_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'snapshot', v.snapshot)
  from public.outlets o
  join public.menus m on m.outlet_id = o.id and m.slug = p_menu_slug and m.deleted_at is null
  join public.menu_versions v on v.id = m.published_version_id
  where o.slug = p_outlet_slug and o.deleted_at is null and app.account_online(o.account_id);
$$;
revoke all on function public.guest_menus(text), public.guest_menu(text, text) from public;
grant execute on function public.guest_menus(text), public.guest_menu(text, text) to anon, authenticated, service_role;

-- The tables themselves become the team's alone in 20261218000000_guest_reads_lockdown.sql,
-- pushed once the website reading through these functions is live (the site before it still
-- reads the tables).

-- ---- Every guest address, for the Proxy's 404s --------------------------------------------------
-- Venues not deleted (an offline one still answers with its "not available" page) and their
-- published menus; menu is null for a venue's own row.
create function public.guest_addresses() returns table (outlet text, menu text)
language sql stable security definer set search_path = '' as $$
  select o.slug, null::text from public.outlets o where o.deleted_at is null
  union all
  select o.slug, m.slug from public.outlets o
    join public.menus m on m.outlet_id = o.id and m.deleted_at is null and m.published_version_id is not null
    where o.deleted_at is null;
$$;
revoke all on function public.guest_addresses() from public, anon, authenticated;
grant execute on function public.guest_addresses() to service_role;
