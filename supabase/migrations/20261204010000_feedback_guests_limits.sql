-- Guest feedback, the opt-in guest list, plan limits and the WhatsApp message log.
-- Release 1 collects feedback and opted-in contacts. WhatsApp sending is release 2:
-- message_log exists so allowances can be counted later, but nothing writes to it yet.

-- ---------------------------------------------------------------------------
-- Plan limits. Staff edit these with the plan; is_placeholder stays until real pricing.
-- ---------------------------------------------------------------------------

alter table public.plans
  add column allows_feedback boolean not null default false,
  add column allows_guest_list boolean not null default false,
  add column allows_monthly_report boolean not null default false,
  add column team_changes_per_month integer not null default 10 check (team_changes_per_month >= 0),
  add column whatsapp_messages_per_month integer not null default 0 check (whatsapp_messages_per_month >= 0),
  add column whatsapp_broadcasts_per_month integer not null default 0 check (whatsapp_broadcasts_per_month >= 0);

update public.plans set
  allows_feedback = code in ('standard', 'premium'),
  allows_guest_list = code in ('standard', 'premium'),
  allows_monthly_report = code = 'premium',
  whatsapp_messages_per_month = case code when 'standard' then 500 when 'premium' then 1500 else 0 end,
  whatsapp_broadcasts_per_month = case code when 'premium' then 1 else 0 end,
  features = case code
    when 'basic' then '["QR menu with photos and prices","Edit your menu any time, plus 10 changes a month by our team","Today''s Special banner"]'::jsonb
    when 'standard' then '["Everything in Basic","Dish ratings and guest feedback","Share on Google button","Opt-in guest list","WhatsApp thank-you messages (coming soon)"]'::jsonb
    else '["Everything in Standard","Monthly top-dishes & ratings report","WhatsApp thank-you messages and 1 festival broadcast a month (coming soon)"]'::jsonb
  end,
  excluded = case code
    when 'basic' then '["Dish ratings, guest feedback & Google review button","Opt-in guest list","Monthly report"]'::jsonb
    when 'standard' then '["Monthly top-dishes & ratings report"]'::jsonb
    else '[]'::jsonb
  end;

create function app.plan_allows(p_account uuid, p_feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case p_feature
      when 'feedback' then p.allows_feedback
      when 'guest_list' then p.allows_guest_list
      when 'monthly_report' then p.allows_monthly_report
    end
    from public.accounts a join public.plans p on p.id = a.plan_id
    where a.id = p_account and a.deleted_at is null and a.status <> 'suspended'), false);
$$;
revoke all on function app.plan_allows(uuid, text) from public;
grant execute on function app.plan_allows(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Outlet details used by feedback, and more reserved web addresses.
-- ---------------------------------------------------------------------------

alter table public.outlets
  add column google_review_url text
    check (google_review_url is null or google_review_url ~ '^https://[^\s]+$');

do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.outlets'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) like '%''admin''%'
  loop
    execute format('alter table public.outlets drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.outlets add constraint outlets_slug_not_reserved check (slug not in (
  'admin', 'api', 'app', 'assets', 'auth', 'demo', 'feedback', 'fonts', 'images', 'login',
  'logout', 'menus', 'optout', 'pricing', 'privacy', 'static', 'terms', 'www'));

-- ---------------------------------------------------------------------------
-- Feedback. Written only through submit_feedback(), called by the website's server.
-- ---------------------------------------------------------------------------

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  outlet_id uuid not null,
  menu_id uuid,
  qr_link_id uuid,
  rating smallint not null check (rating between 1 and 5),
  comment text not null default '' check (length(comment) <= 1000),
  is_hidden boolean not null default false,
  client_hash text not null check (length(client_hash) between 16 and 128),
  created_at timestamptz not null default now(),
  unique (id, account_id),
  foreign key (outlet_id, account_id) references public.outlets (id, account_id) on delete cascade,
  foreign key (menu_id, account_id) references public.menus (id, account_id) on delete set null (menu_id),
  foreign key (qr_link_id, account_id) references public.qr_links (id, account_id) on delete set null (qr_link_id)
);
create index feedback_account_idx on public.feedback (account_id, created_at desc);
create index feedback_rate_idx on public.feedback (outlet_id, client_hash, created_at);

create table public.feedback_dishes (
  feedback_id uuid not null,
  dish_id uuid not null,
  account_id uuid not null,
  rating smallint not null check (rating between 1 and 5),
  primary key (feedback_id, dish_id),
  foreign key (feedback_id, account_id) references public.feedback (id, account_id) on delete cascade,
  foreign key (dish_id, account_id) references public.dishes (id, account_id) on delete cascade
);
create index feedback_dishes_account_idx on public.feedback_dishes (account_id);
create index feedback_dishes_dish_idx on public.feedback_dishes (dish_id);

-- Guests who chose to leave their details. One row per phone number per account.
create table public.guest_contacts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  name text not null default '' check (length(name) <= 80),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  consent_text text not null check (length(consent_text) > 0),
  consented_at timestamptz not null default now(),
  first_feedback_id uuid,
  unsubscribed_at timestamptz,
  opt_out_token uuid not null default gen_random_uuid() unique,
  created_at timestamptz not null default now(),
  unique (id, account_id),
  unique (account_id, phone),
  foreign key (first_feedback_id, account_id) references public.feedback (id, account_id) on delete set null (first_feedback_id)
);
create index guest_contacts_account_idx on public.guest_contacts (account_id, created_at desc);

-- Release 2: every WhatsApp message sent, for allowances and delivery status.
create table public.message_log (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  contact_id uuid,
  kind text not null check (kind in ('thank_you', 'broadcast')),
  status text not null default 'queued' check (status in ('queued', 'sent', 'delivered', 'read', 'failed')),
  provider_message_id text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (contact_id, account_id) references public.guest_contacts (id, account_id) on delete set null (contact_id)
);
create index message_log_account_idx on public.message_log (account_id, created_at desc);

create trigger touch before update on public.message_log for each row execute function app.touch();
create trigger audit after update or delete on public.feedback for each row execute function app.audit();
create trigger audit after update or delete on public.guest_contacts for each row execute function app.audit();

-- Save one guest's feedback. Called by the website server with the secret key, which
-- supplies client_hash (a salted hash of the guest's network address) for rate limiting.
-- Returns {feedback_id, opt_out_token}; the token is null unless contact details were
-- saved. Raises with a reason a guest can be shown.
create function public.submit_feedback(
  p_outlet_slug text,
  p_menu_slug text,
  p_qr_code text,
  p_rating integer,
  p_comment text,
  p_dish_ratings jsonb,
  p_contact_name text,
  p_contact_phone text,
  p_consent_text text,
  p_client_hash text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.outlets;
  v_menu uuid;
  v_qr uuid;
  v_id uuid;
  v_token uuid;
  r jsonb;
begin
  select * into o from public.outlets where slug = p_outlet_slug and deleted_at is null;
  if not found then raise exception 'unknown restaurant' using errcode = 'P0002'; end if;
  if not app.plan_allows(o.account_id, 'feedback') then
    raise exception 'feedback is not enabled for this restaurant' using errcode = '42501';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'rating must be between 1 and 5' using errcode = '22023';
  end if;
  if p_client_hash is null or length(p_client_hash) < 16 then
    raise exception 'missing client hash' using errcode = '22023';
  end if;
  if (select count(*) from public.feedback
      where outlet_id = o.id and client_hash = p_client_hash
        and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'too many submissions, please try again later' using errcode = '54000';
  end if;

  select id into v_menu from public.menus
    where outlet_id = o.id and slug = p_menu_slug and deleted_at is null and published_version_id is not null;
  select id into v_qr from public.qr_links where code = p_qr_code and outlet_id = o.id;

  insert into public.feedback (account_id, outlet_id, menu_id, qr_link_id, rating, comment, client_hash)
  values (o.account_id, o.id, v_menu, v_qr, p_rating, left(coalesce(trim(p_comment), ''), 1000), p_client_hash)
  returning id into v_id;

  if p_dish_ratings is not null and jsonb_typeof(p_dish_ratings) = 'array' then
    if jsonb_array_length(p_dish_ratings) > 50 then
      raise exception 'too many dish ratings' using errcode = '22023';
    end if;
    for r in select * from jsonb_array_elements(p_dish_ratings) loop
      if (r ->> 'rating') ~ '^[1-5]$' then
        -- Only dishes of this restaurant that guests can currently see.
        insert into public.feedback_dishes (feedback_id, dish_id, account_id, rating)
        select v_id, d.id, o.account_id, (r ->> 'rating')::smallint
        from public.dishes d
        where d.id::text = (r ->> 'dish_id') and d.account_id = o.account_id and d.deleted_at is null
        on conflict do nothing;
      end if;
    end loop;
  end if;

  if nullif(trim(coalesce(p_contact_phone, '')), '') is not null
     and app.plan_allows(o.account_id, 'guest_list') then
    if nullif(trim(coalesce(p_consent_text, '')), '') is null then
      raise exception 'consent is required to save contact details' using errcode = '22023';
    end if;
    insert into public.guest_contacts as gc (account_id, name, phone, consent_text, first_feedback_id)
    values (o.account_id, left(trim(coalesce(p_contact_name, '')), 80), trim(p_contact_phone), p_consent_text, v_id)
    on conflict (account_id, phone) do update
      set name = case when excluded.name <> '' then excluded.name else gc.name end,
          consent_text = excluded.consent_text,
          consented_at = now(),
          unsubscribed_at = null
    returning opt_out_token into v_token;
  end if;

  return jsonb_build_object('feedback_id', v_id, 'opt_out_token', v_token);
end;
$$;

-- What a guest-facing page may offer for one restaurant, without exposing the plan.
create function public.outlet_features(p_slug text)
returns table (feedback boolean, guest_list boolean)
language sql stable security definer set search_path = '' as $$
  select app.plan_allows(o.account_id, 'feedback'), app.plan_allows(o.account_id, 'guest_list')
  from public.outlets o where o.slug = p_slug and o.deleted_at is null;
$$;

-- A guest removes themselves from a restaurant's list using the link they were given.
create function public.opt_out(p_token uuid) returns boolean
language sql security definer set search_path = '' as $$
  update public.guest_contacts set unsubscribed_at = coalesce(unsubscribed_at, now())
  where opt_out_token = p_token
  returning true;
$$;

-- Ratings guests see on a menu: only for plans with feedback, only with 3 or more ratings.
create function public.menu_dish_ratings(p_menu uuid)
returns table (dish_id uuid, average numeric, ratings bigint)
language sql stable security definer set search_path = '' as $$
  select fd.dish_id, round(avg(fd.rating)::numeric, 1), count(*)
  from public.menus m
  join public.categories c on c.menu_id = m.id
  join public.dishes d on d.category_id = c.id and d.deleted_at is null
  join public.feedback_dishes fd on fd.dish_id = d.id
  join public.feedback f on f.id = fd.feedback_id and not f.is_hidden
  where m.id = p_menu and m.deleted_at is null and m.published_version_id is not null
    and app.plan_allows(m.account_id, 'feedback')
  group by fd.dish_id
  having count(*) >= 3;
$$;

-- Premium report: dish ratings for one calendar month.
create function public.monthly_dish_report(p_account uuid, p_month date)
returns table (dish_id uuid, dish_name text, average numeric, ratings bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.can_edit(p_account) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not (app.is_staff() or app.plan_allows(p_account, 'monthly_report')) then
    raise exception 'the monthly report is not part of this plan' using errcode = '42501';
  end if;
  return query
    select d.id, d.name, round(avg(fd.rating)::numeric, 1), count(*)
    from public.feedback_dishes fd
    join public.feedback f on f.id = fd.feedback_id and not f.is_hidden
    join public.dishes d on d.id = fd.dish_id
    where fd.account_id = p_account
      and f.created_at >= date_trunc('month', p_month)
      and f.created_at < date_trunc('month', p_month) + interval '1 month'
    group by d.id, d.name
    order by avg(fd.rating) desc, count(*) desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security and privileges
-- ---------------------------------------------------------------------------

alter table public.feedback enable row level security;
alter table public.feedback_dishes enable row level security;
alter table public.guest_contacts enable row level security;
alter table public.message_log enable row level security;

create policy feedback_member_read on public.feedback for select to authenticated using (app.can_edit(account_id));
create policy feedback_member_hide on public.feedback for update to authenticated
  using (app.can_edit(account_id)) with check (app.can_edit(account_id));
create policy feedback_dishes_member_read on public.feedback_dishes for select to authenticated using (app.can_edit(account_id));

-- The guest list is visible only while the plan includes it.
create policy guest_contacts_member_read on public.guest_contacts for select to authenticated
  using (app.can_edit(account_id) and (app.is_staff() or app.plan_allows(account_id, 'guest_list')));
create policy guest_contacts_member_update on public.guest_contacts for update to authenticated
  using (app.can_edit(account_id)) with check (app.can_edit(account_id));
create policy guest_contacts_member_delete on public.guest_contacts for delete to authenticated using (app.can_edit(account_id));

create policy message_log_member_read on public.message_log for select to authenticated using (app.can_edit(account_id));

revoke all on public.feedback, public.feedback_dishes, public.guest_contacts, public.message_log from anon, authenticated;
grant select on public.feedback, public.feedback_dishes, public.message_log to authenticated;
grant update (is_hidden) on public.feedback to authenticated;
grant select, delete on public.guest_contacts to authenticated;
grant update (unsubscribed_at) on public.guest_contacts to authenticated;
grant all on public.feedback, public.feedback_dishes, public.guest_contacts, public.message_log to service_role;

revoke all on function public.submit_feedback(text, text, text, integer, text, jsonb, text, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_feedback(text, text, text, integer, text, jsonb, text, text, text, text) to service_role;
revoke all on function public.outlet_features(text) from public;
grant execute on function public.outlet_features(text) to anon, authenticated, service_role;
revoke all on function public.opt_out(uuid) from public;
grant execute on function public.opt_out(uuid) to anon, authenticated, service_role;
revoke all on function public.menu_dish_ratings(uuid) from public;
grant execute on function public.menu_dish_ratings(uuid) to anon, authenticated, service_role;
revoke all on function public.monthly_dish_report(uuid, date) from public;
grant execute on function public.monthly_dish_report(uuid, date) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Publishing. The snapshot logic moves to a private function so the website server
-- (secret key) and seed scripts can publish without a signed-in user, while
-- public.publish_menu keeps its permission check for staff and owners.
-- ---------------------------------------------------------------------------

create function app.publish_menu_unchecked(p_menu uuid, p_actor uuid) returns uuid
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
      where c.menu_id = m.id), '[]'::jsonb))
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

create or replace function public.publish_menu(p_menu uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_account uuid;
begin
  select account_id into v_account from public.menus where id = p_menu and deleted_at is null;
  if v_account is null or not app.can_edit(v_account) then
    raise exception 'not allowed to publish this menu' using errcode = '42501';
  end if;
  return app.publish_menu_unchecked(p_menu, (select auth.uid()));
end;
$$;
revoke all on function public.publish_menu(uuid) from public, anon;
grant execute on function public.publish_menu(uuid) to authenticated, service_role;
