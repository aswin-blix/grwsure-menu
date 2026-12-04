-- GRWSURE multi-restaurant foundation.
-- One database for every customer. Each customer-owned row carries account_id and
-- row-level security decides who may read or change it. Guests (the anon role) can
-- read only published menu snapshots and other public facts.

create schema if not exists app;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- GRWSURE team members. Rows are added with the service role only.
create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Subscription plans shown on the sales page and assigned to accounts.
-- Staff edit these from the admin. is_placeholder keeps the "illustrative" label on.
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(trim(name)) > 0),
  description text not null default '',
  currency char(3) not null default 'INR',
  monthly_price numeric(12,2) not null check (monthly_price >= 0),
  annual_months_charged smallint not null default 10 check (annual_months_charged between 1 and 12),
  setup_fee numeric(12,2) not null default 0 check (setup_fee >= 0),
  features jsonb not null default '[]'::jsonb check (jsonb_typeof(features) = 'array'),
  excluded jsonb not null default '[]'::jsonb check (jsonb_typeof(excluded) = 'array'),
  max_outlets integer check (max_outlets > 0),
  is_featured boolean not null default false,
  is_placeholder boolean not null default true,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A customer: one restaurant or one hotel.
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  kind text not null default 'restaurant' check (kind in ('restaurant', 'hotel')),
  plan_id uuid references public.plans (id) on delete restrict,
  status text not null default 'trial' check (status in ('trial', 'active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Which login belongs to which account.
create table public.memberships (
  account_id uuid not null references public.accounts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'manager')),
  created_at timestamptz not null default now(),
  primary key (account_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);

-- A venue under an account. Its slug is the public web address.
create table public.outlets (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 60)
    check (slug not in ('admin', 'api', 'app', 'assets', 'demo', 'fonts', 'images', 'login',
                        'logout', 'menus', 'pricing', 'static', 'www')),
  name text not null check (length(trim(name)) > 0),
  tagline text not null default '',
  logo_path text,
  currency char(3) not null default 'INR',
  timezone text not null default 'Asia/Kolkata',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, account_id)
);
create index outlets_account_idx on public.outlets (account_id);

create table public.menus (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  outlet_id uuid not null,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  kind text not null default 'standard' check (kind in ('standard', 'event')),
  theme text not null default 'classic' check (theme in ('classic', 'christmas', 'indian', 'diwali')),
  title text not null check (length(trim(title)) > 0),
  subtitle text not null default '',
  intro text not null default '',
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  starts_on date,
  ends_on date,
  published_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, account_id),
  check (ends_on is null or starts_on is null or ends_on >= starts_on),
  foreign key (outlet_id, account_id) references public.outlets (id, account_id) on delete cascade
);
create index menus_account_idx on public.menus (account_id);
create unique index menus_outlet_slug_live on public.menus (outlet_id, slug) where deleted_at is null;

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  menu_id uuid not null,
  name text not null check (length(trim(name)) > 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, account_id),
  unique (menu_id, name),
  foreign key (menu_id, account_id) references public.menus (id, account_id) on delete cascade
);
create index categories_account_idx on public.categories (account_id);

create table public.dishes (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  category_id uuid not null,
  name text not null check (length(trim(name)) > 0),
  detail text not null default '',
  price numeric(12,3) check (price >= 0),   -- null for buffet items priced on the menu
  veg boolean,                               -- null when ingredients need confirming
  image_path text,
  image_alt text not null default '',
  is_special boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, account_id),
  foreign key (category_id, account_id) references public.categories (id, account_id) on delete cascade
);
create index dishes_account_idx on public.dishes (account_id);
create index dishes_category_idx on public.dishes (category_id);
create unique index dishes_category_name_live on public.dishes (category_id, name) where deleted_at is null;

-- What guests see: a frozen copy of a menu, written only by publish_menu().
create table public.menu_versions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  menu_id uuid not null,
  version integer not null check (version > 0),
  snapshot jsonb not null,
  published_by uuid references auth.users (id) on delete set null,
  published_at timestamptz not null default now(),
  unique (menu_id, version),
  unique (id, menu_id),
  foreign key (menu_id, account_id) references public.menus (id, account_id) on delete cascade
);
create index menu_versions_account_idx on public.menu_versions (account_id);

-- A menu can only point at one of its own versions.
alter table public.menus
  add constraint menus_published_version_fk
  foreign key (published_version_id, id) references public.menu_versions (id, menu_id);

-- Sold-out is live state outside the snapshot: a row here means "unavailable now".
create table public.sold_out (
  dish_id uuid primary key,
  account_id uuid not null,
  marked_at timestamptz not null default now(),
  foreign key (dish_id, account_id) references public.dishes (id, account_id) on delete cascade
);
create index sold_out_account_idx on public.sold_out (account_id);

-- The short code printed in a QR. Destination can change without reprinting.
create table public.qr_links (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  outlet_id uuid not null,
  menu_id uuid,
  code text not null unique check (code ~ '^[a-z0-9]{4,16}$'),
  label text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, account_id),
  foreign key (outlet_id, account_id) references public.outlets (id, account_id) on delete cascade,
  foreign key (menu_id, account_id) references public.menus (id, account_id) on delete cascade
);
create index qr_links_account_idx on public.qr_links (account_id);

-- One row per QR code per day, written only by record_scan().
create table public.scan_daily (
  qr_link_id uuid not null,
  account_id uuid not null,
  day date not null,
  scans integer not null default 0 check (scans >= 0),
  primary key (qr_link_id, day),
  foreign key (qr_link_id, account_id) references public.qr_links (id, account_id) on delete cascade
);
create index scan_daily_account_idx on public.scan_daily (account_id, day);

-- Who changed what. Written only by triggers; kept after the row is gone.
create table public.audit_log (
  id bigint generated always as identity primary key,
  account_id uuid,
  actor uuid,
  action text not null,
  entity text not null,
  entity_id uuid,
  at timestamptz not null default now()
);
create index audit_log_account_idx on public.audit_log (account_id, at desc);

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------

create function app.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()));
$$;

create function app.can_edit(p_account uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_staff() or exists (
    select 1 from public.memberships m
    where m.account_id = p_account and m.user_id = (select auth.uid())
  );
$$;

create function app.touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function app.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
begin
  if tg_op = 'DELETE' then r := to_jsonb(old); else r := to_jsonb(new); end if;
  insert into public.audit_log (account_id, actor, action, entity, entity_id)
  values (
    case when tg_table_name = 'accounts' then (r ->> 'id')::uuid else (r ->> 'account_id')::uuid end,
    (select auth.uid()),
    tg_op,
    tg_table_name,
    coalesce(r ->> 'id', r ->> 'dish_id')::uuid
  );
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['plans','accounts','outlets','menus','categories','dishes','qr_links'] loop
    execute format('create trigger touch before update on public.%I for each row execute function app.touch()', t);
  end loop;
  foreach t in array array['plans','accounts','outlets','menus','categories','dishes','qr_links','sold_out','menu_versions'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
  end loop;
end;
$$;

-- Freeze the menu as guests should see it and make that copy live.
create function public.publish_menu(p_menu uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  m public.menus;
  v_id uuid;
  v_number integer;
  v_snapshot jsonb;
begin
  select * into m from public.menus where id = p_menu and deleted_at is null for update;
  if not found or not app.can_edit(m.account_id) then
    raise exception 'not allowed to publish this menu' using errcode = '42501';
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
      where c.menu_id = m.id), '[]'::jsonb))
  into v_snapshot;

  select coalesce(max(version), 0) + 1 into v_number from public.menu_versions where menu_id = m.id;

  insert into public.menu_versions (account_id, menu_id, version, snapshot, published_by)
  values (m.account_id, m.id, v_number, v_snapshot, (select auth.uid()))
  returning id into v_id;

  update public.menus set published_version_id = v_id where id = m.id;
  return v_id;
end;
$$;

-- Count a scan and say where the code leads. Unknown or inactive codes return no row.
create function public.record_scan(p_code text)
returns table (outlet_slug text, menu_slug text)
language plpgsql security definer set search_path = '' as $$
declare
  l public.qr_links;
  o public.outlets;
begin
  select * into l from public.qr_links where code = p_code and is_active;
  if not found then return; end if;
  select * into o from public.outlets where id = l.outlet_id and deleted_at is null;
  if not found then return; end if;

  insert into public.scan_daily as sd (qr_link_id, account_id, day, scans)
  values (l.id, l.account_id, (now() at time zone o.timezone)::date, 1)
  on conflict (qr_link_id, day) do update set scans = sd.scans + 1;

  return query
    select o.slug, (select mn.slug from public.menus mn
                    where mn.id = l.menu_id and mn.deleted_at is null);
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.staff enable row level security;
alter table public.plans enable row level security;
alter table public.accounts enable row level security;
alter table public.memberships enable row level security;
alter table public.outlets enable row level security;
alter table public.menus enable row level security;
alter table public.categories enable row level security;
alter table public.dishes enable row level security;
alter table public.menu_versions enable row level security;
alter table public.sold_out enable row level security;
alter table public.qr_links enable row level security;
alter table public.scan_daily enable row level security;
alter table public.audit_log enable row level security;

create policy staff_read on public.staff for select to authenticated
  using (user_id = (select auth.uid()) or app.is_staff());

create policy plans_public_read on public.plans for select to anon, authenticated
  using (is_active or app.is_staff());
create policy plans_staff_insert on public.plans for insert to authenticated with check (app.is_staff());
create policy plans_staff_update on public.plans for update to authenticated
  using (app.is_staff()) with check (app.is_staff());
create policy plans_staff_delete on public.plans for delete to authenticated using (app.is_staff());

-- Owners can see their account but only staff can create it or change its plan and status.
create policy accounts_read on public.accounts for select to authenticated using (app.can_edit(id));
create policy accounts_staff_insert on public.accounts for insert to authenticated with check (app.is_staff());
create policy accounts_staff_update on public.accounts for update to authenticated
  using (app.is_staff()) with check (app.is_staff());
create policy accounts_staff_delete on public.accounts for delete to authenticated using (app.is_staff());

create policy memberships_read on public.memberships for select to authenticated using (app.can_edit(account_id));
create policy memberships_staff_insert on public.memberships for insert to authenticated with check (app.is_staff());
create policy memberships_staff_update on public.memberships for update to authenticated
  using (app.is_staff()) with check (app.is_staff());
create policy memberships_staff_delete on public.memberships for delete to authenticated using (app.is_staff());

create policy outlets_public_read on public.outlets for select to anon, authenticated
  using (deleted_at is null or app.can_edit(account_id));
create policy outlets_staff_insert on public.outlets for insert to authenticated with check (app.is_staff());
create policy outlets_member_update on public.outlets for update to authenticated
  using (app.can_edit(account_id)) with check (app.can_edit(account_id));
create policy outlets_staff_delete on public.outlets for delete to authenticated using (app.is_staff());

create policy menus_public_read on public.menus for select to anon, authenticated
  using ((deleted_at is null and published_version_id is not null) or app.can_edit(account_id));
create policy menus_member_insert on public.menus for insert to authenticated with check (app.can_edit(account_id));
create policy menus_member_update on public.menus for update to authenticated
  using (app.can_edit(account_id)) with check (app.can_edit(account_id));
create policy menus_member_delete on public.menus for delete to authenticated using (app.can_edit(account_id));

create policy categories_member_read on public.categories for select to authenticated using (app.can_edit(account_id));
create policy categories_member_insert on public.categories for insert to authenticated with check (app.can_edit(account_id));
create policy categories_member_update on public.categories for update to authenticated
  using (app.can_edit(account_id)) with check (app.can_edit(account_id));
create policy categories_member_delete on public.categories for delete to authenticated using (app.can_edit(account_id));

create policy dishes_member_read on public.dishes for select to authenticated using (app.can_edit(account_id));
create policy dishes_member_insert on public.dishes for insert to authenticated with check (app.can_edit(account_id));
create policy dishes_member_update on public.dishes for update to authenticated
  using (app.can_edit(account_id)) with check (app.can_edit(account_id));
create policy dishes_member_delete on public.dishes for delete to authenticated using (app.can_edit(account_id));

-- Guests read only the version that is live right now; members read their history.
create policy menu_versions_read on public.menu_versions for select to anon, authenticated
  using (
    exists (select 1 from public.menus m
            where m.published_version_id = menu_versions.id and m.deleted_at is null)
    or app.can_edit(account_id));

create policy sold_out_public_read on public.sold_out for select to anon, authenticated using (true);
create policy sold_out_member_insert on public.sold_out for insert to authenticated with check (app.can_edit(account_id));
create policy sold_out_member_delete on public.sold_out for delete to authenticated using (app.can_edit(account_id));

create policy qr_links_public_read on public.qr_links for select to anon, authenticated
  using (is_active or app.can_edit(account_id));
create policy qr_links_member_insert on public.qr_links for insert to authenticated with check (app.can_edit(account_id));
create policy qr_links_member_update on public.qr_links for update to authenticated
  using (app.can_edit(account_id)) with check (app.can_edit(account_id));
create policy qr_links_member_delete on public.qr_links for delete to authenticated using (app.can_edit(account_id));

create policy scan_daily_member_read on public.scan_daily for select to authenticated using (app.can_edit(account_id));
create policy audit_log_member_read on public.audit_log for select to authenticated
  using (app.is_staff() or (account_id is not null and app.can_edit(account_id)));

-- ---------------------------------------------------------------------------
-- Privileges. Stated explicitly so nothing depends on project defaults.
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema app from public;

grant usage on schema app to anon, authenticated, service_role;
grant execute on function app.is_staff(), app.can_edit(uuid) to anon, authenticated, service_role;

grant select on public.plans, public.outlets, public.menus, public.menu_versions,
  public.sold_out, public.qr_links to anon;

grant select on public.staff, public.menu_versions, public.scan_daily, public.audit_log to authenticated;
grant select, insert, update, delete on public.plans, public.accounts, public.memberships,
  public.outlets, public.menus, public.categories, public.dishes, public.qr_links to authenticated;
grant select, insert, delete on public.sold_out to authenticated;

grant execute on function public.publish_menu(uuid) to authenticated, service_role;
grant execute on function public.record_scan(text) to anon, authenticated, service_role;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ---------------------------------------------------------------------------
-- Placeholder plans. Not confirmed GRWSURE pricing; staff replace these in the admin.
-- ---------------------------------------------------------------------------

insert into public.plans
  (code, name, description, monthly_price, setup_fee, is_featured, sort_order, features, excluded)
values
  ('basic', 'Basic', 'A beautiful menu on every phone.', 499, 4999, false, 1,
   '["QR menu with photos and prices","10 menu changes per month","Today''s Special banner"]',
   '["Dish reviews & Google review button","WhatsApp thank-you & customer list","Festival broadcast & monthly report"]'),
  ('standard', 'Standard', 'Turn a good meal into a connection.', 999, 4999, true, 2,
   '["Everything in Basic","Dish ratings and reviews","Share on Google button","500 WhatsApp thank-you messages / month","Customer phone list"]',
   '["Festival broadcast & monthly report"]'),
  ('premium', 'Premium', 'Keep the conversation going.', 1499, 4999, false, 3,
   '["Everything in Basic","Dish ratings & Google review button","1,500 WhatsApp thank-you messages / month","Customer phone list","1 festival offer broadcast / month","Monthly top-dishes & ratings report"]',
   '[]');
