-- Ordering from the table (5 December 2026). A guest who scanned a table's QR code picks
-- dishes on an everyday menu and sends the order; the restaurant sees it on the admin's
-- Orders screen and moves it through new -> accepted -> served (or cancelled). The guest
-- follows the status with a private link. Payment stays at the counter.
--
--  * Orders are written only by place_order(), called by the website server with the
--    secret key. Prices, names and sizes come from the published menu, never the browser.
--  * An order needs an active QR code of that venue: its label is the table name.
--  * Ordering is a plan feature, and each venue can pause it (kitchen busy or closed).

-- ---------------------------------------------------------------------------
-- Plan switch and venue pause
-- ---------------------------------------------------------------------------

alter table public.plans add column allows_ordering boolean not null default false;

update public.plans set
  allows_ordering = code in ('standard', 'premium'),
  features = case code
    when 'standard' then features || '["Order from the table, with live order status"]'::jsonb
    when 'premium' then features || '["Order from the table, with live order status"]'::jsonb
    else features end,
  excluded = case code
    when 'basic' then excluded || '["Ordering from the table"]'::jsonb
    else excluded end;

create or replace function app.plan_allows(p_account uuid, p_feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case p_feature
      when 'feedback' then p.allows_feedback
      when 'guest_list' then p.allows_guest_list
      when 'monthly_report' then p.allows_monthly_report
      when 'ordering' then p.allows_ordering
    end
    from public.accounts a join public.plans p on p.id = a.plan_id
    where a.id = p_account and a.deleted_at is null and a.status not in ('suspended', 'cancelled')), false);
$$;

alter table public.outlets add column ordering_paused boolean not null default false;

-- /order/<link> is the guest's order status page, so no venue may use that address.
alter table public.outlets drop constraint outlets_slug_not_reserved;
alter table public.outlets add constraint outlets_slug_not_reserved check (slug not in (
  'admin', 'api', 'app', 'assets', 'auth', 'demo', 'feedback', 'fonts', 'images', 'login',
  'logout', 'menus', 'optout', 'order', 'orders', 'pricing', 'privacy', 'static', 'terms', 'www'));

-- Guests may order while the plan includes it, the venue is online and not paused.
drop function public.outlet_features(text);
create function public.outlet_features(p_slug text)
returns table (feedback boolean, guest_list boolean, online boolean, ordering boolean)
language sql stable security definer set search_path = '' as $$
  select app.plan_allows(o.account_id, 'feedback'), app.plan_allows(o.account_id, 'guest_list'),
         app.account_online(o.account_id),
         app.plan_allows(o.account_id, 'ordering') and app.account_online(o.account_id) and not o.ordering_paused
  from public.outlets o where o.slug = p_slug and o.deleted_at is null;
$$;
revoke all on function public.outlet_features(text) from public;
grant execute on function public.outlet_features(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  outlet_id uuid not null,
  menu_id uuid,
  qr_link_id uuid,
  -- Counts from 1 each day in the venue's time zone; what staff call out.
  number integer not null check (number > 0),
  table_label text not null default '' check (length(table_label) <= 80),
  guest_name text not null default '' check (length(guest_name) <= 60),
  note text not null default '' check (length(note) <= 300),
  status text not null default 'new' check (status in ('new', 'accepted', 'served', 'cancelled')),
  total numeric(10, 2) not null check (total >= 0),
  client_hash text not null check (length(client_hash) between 16 and 128),
  -- The guest's private link to the status page.
  status_token uuid not null default gen_random_uuid() unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, account_id),
  foreign key (outlet_id, account_id) references public.outlets (id, account_id) on delete cascade,
  foreign key (menu_id, account_id) references public.menus (id, account_id) on delete set null (menu_id),
  foreign key (qr_link_id, account_id) references public.qr_links (id, account_id) on delete set null (qr_link_id)
);
create index orders_outlet_idx on public.orders (outlet_id, created_at desc);
create index orders_account_idx on public.orders (account_id, created_at desc);
create index orders_rate_idx on public.orders (outlet_id, client_hash, created_at);

-- One line per dish and size. Name, size and price are copied, so editing the menu
-- later never changes an order already placed.
create table public.order_items (
  order_id uuid not null,
  position smallint not null check (position between 1 and 30),
  account_id uuid not null,
  dish_id uuid,
  name text not null check (length(name) between 1 and 80),
  option_label text not null default '' check (length(option_label) <= 40),
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  quantity smallint not null check (quantity between 1 and 20),
  primary key (order_id, position),
  foreign key (order_id, account_id) references public.orders (id, account_id) on delete cascade,
  foreign key (dish_id, account_id) references public.dishes (id, account_id) on delete set null (dish_id)
);
create index order_items_account_idx on public.order_items (account_id);

create trigger touch before update on public.orders for each row execute function app.touch();

-- Place one order. p_items is [{"dish_id": "...", "option": "Half" | null, "quantity": 2}].
-- Returns {order_id, number, status_token}. Raises with a reason a guest can be shown:
--   P0002 unknown venue or menu · 42501 ordering not available · GR001 not from a table code
--   GR002 a dish can't be ordered (sold out, removed, no price) · 22023 bad input · 54000 too many orders
create function public.place_order(
  p_outlet_slug text,
  p_menu_slug text,
  p_qr_code text,
  p_items jsonb,
  p_guest_name text,
  p_note text,
  p_client_hash text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.outlets;
  q public.qr_links;
  m public.menus;
  v_snapshot jsonb;
  v_item jsonb;
  v_dish jsonb;
  v_option jsonb;
  v_label text;
  v_price numeric;
  v_qty integer;
  v_total numeric := 0;
  v_count integer := 0;
  v_number integer;
  v_id uuid;
  v_token uuid;
  v_lines jsonb := '[]'::jsonb;
begin
  -- Locking the venue row numbers its orders one at a time.
  select * into o from public.outlets where slug = p_outlet_slug and deleted_at is null for update;
  if not found then raise exception 'unknown restaurant' using errcode = 'P0002'; end if;
  if not (app.plan_allows(o.account_id, 'ordering') and app.account_online(o.account_id)) then
    raise exception 'Ordering isn''t available at this restaurant.' using errcode = '42501';
  end if;
  if o.ordering_paused then
    raise exception 'The kitchen isn''t taking orders right now. Please ask the staff.' using errcode = '42501';
  end if;
  if p_client_hash is null or length(p_client_hash) < 16 then
    raise exception 'missing client hash' using errcode = '22023';
  end if;

  select * into q from public.qr_links
    where code = coalesce(p_qr_code, '') and outlet_id = o.id and is_active;
  if not found then
    raise exception 'Please scan the QR code on your table to order.' using errcode = 'GR001';
  end if;

  select * into m from public.menus
    where outlet_id = o.id and slug = p_menu_slug and deleted_at is null
      and published_version_id is not null and kind = 'standard';
  if not found then raise exception 'This menu doesn''t take orders.' using errcode = 'P0002'; end if;
  select snapshot into v_snapshot from public.menu_versions where id = m.published_version_id;

  if (select count(*) from public.orders
      where outlet_id = o.id and client_hash = p_client_hash and created_at > now() - interval '10 minutes') >= 5
     or (select count(*) from public.orders
         where qr_link_id = q.id and status = 'new' and created_at > now() - interval '2 hours') >= 5 then
    raise exception 'Several orders from this table are waiting. Please ask the staff before ordering more.' using errcode = '54000';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Please add at least one dish.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 30 then
    raise exception 'Please keep one order under 30 different dishes.' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if coalesce(v_item ->> 'quantity', '') !~ '^[0-9]{1,2}$' or (v_item ->> 'quantity')::integer not between 1 and 20 then
      raise exception 'Each dish can be ordered 1 to 20 times.' using errcode = '22023';
    end if;
    v_qty := (v_item ->> 'quantity')::integer;
    v_count := v_count + v_qty;

    -- The dish as guests see it: from the published menu, not the draft.
    select d into v_dish
      from jsonb_array_elements(coalesce(v_snapshot -> 'categories', '[]'::jsonb)) c,
           jsonb_array_elements(coalesce(c -> 'dishes', '[]'::jsonb)) d
      where d ->> 'id' = v_item ->> 'dish_id'
      limit 1;
    if v_dish is null then
      raise exception 'A dish in your order is no longer on the menu. Please check your order.' using errcode = 'GR002';
    end if;
    if not exists (select 1 from public.dishes where id = (v_dish ->> 'id')::uuid and account_id = o.account_id and deleted_at is null) then
      raise exception '% is no longer on the menu.', v_dish ->> 'name' using errcode = 'GR002';
    end if;
    if exists (select 1 from public.sold_out where dish_id = (v_dish ->> 'id')::uuid) then
      raise exception '% is sold out. Please remove it from your order.', v_dish ->> 'name' using errcode = 'GR002';
    end if;

    v_label := '';
    v_price := null;
    if jsonb_typeof(v_dish -> 'options') = 'array' and jsonb_array_length(v_dish -> 'options') > 0 then
      select opt into v_option from jsonb_array_elements(v_dish -> 'options') opt
        where opt ->> 'label' = coalesce(v_item ->> 'option', '') limit 1;
      if v_option is null or jsonb_typeof(v_option -> 'price') <> 'number' then
        raise exception 'Please choose a size for %.', v_dish ->> 'name' using errcode = 'GR002';
      end if;
      v_label := v_option ->> 'label';
      v_price := (v_option ->> 'price')::numeric;
    elsif jsonb_typeof(v_dish -> 'price') = 'number' then
      v_price := (v_dish ->> 'price')::numeric;
    end if;
    if v_price is null then
      raise exception '% can''t be ordered here. Please ask the staff.', v_dish ->> 'name' using errcode = 'GR002';
    end if;

    v_total := v_total + v_price * v_qty;
    v_lines := v_lines || jsonb_build_object(
      'dish_id', v_dish ->> 'id', 'name', left(v_dish ->> 'name', 80), 'option', left(v_label, 40),
      'price', v_price, 'quantity', v_qty);
  end loop;

  if v_count > 60 then
    raise exception 'That''s a lot of dishes for one order. Please ask the staff for large orders.' using errcode = '22023';
  end if;

  select coalesce(max(number), 0) + 1 into v_number from public.orders
    where outlet_id = o.id
      and created_at >= (date_trunc('day', now() at time zone o.timezone) at time zone o.timezone);

  insert into public.orders (account_id, outlet_id, menu_id, qr_link_id, number, table_label, guest_name, note, total, client_hash)
  values (o.account_id, o.id, m.id, q.id, v_number, left(q.label, 80),
          left(trim(coalesce(p_guest_name, '')), 60), left(trim(coalesce(p_note, '')), 300), v_total, p_client_hash)
  returning id, status_token into v_id, v_token;

  insert into public.order_items (order_id, position, account_id, dish_id, name, option_label, unit_price, quantity)
  select v_id, ordinality::smallint, o.account_id, (line ->> 'dish_id')::uuid, line ->> 'name', line ->> 'option',
         (line ->> 'price')::numeric, (line ->> 'quantity')::smallint
  from jsonb_array_elements(v_lines) with ordinality as l(line, ordinality);

  return jsonb_build_object('order_id', v_id, 'number', v_number, 'status_token', v_token);
end;
$$;

-- The guest's view of one order, by its private link. Null if the link is unknown.
create function public.order_status(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'number', o.number, 'status', o.status, 'table_label', o.table_label, 'note', o.note,
    'total', o.total, 'currency', v.currency, 'created_at', o.created_at, 'updated_at', o.updated_at,
    'outlet_name', v.name, 'outlet_slug', v.slug, 'menu_slug', m.slug,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'name', i.name, 'option', i.option_label, 'price', i.unit_price, 'quantity', i.quantity) order by i.position)
      from public.order_items i where i.order_id = o.id), '[]'::jsonb))
  from public.orders o
  join public.outlets v on v.id = o.outlet_id
  left join public.menus m on m.id = o.menu_id
  where o.status_token = p_token;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security and privileges. The team reads its orders and changes only status.
-- ---------------------------------------------------------------------------

alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create policy orders_member_read on public.orders for select to authenticated using (app.can_edit(account_id));
create policy orders_member_status on public.orders for update to authenticated
  using (app.can_edit(account_id)) with check (app.can_edit(account_id));
create policy order_items_member_read on public.order_items for select to authenticated using (app.can_edit(account_id));

revoke all on public.orders, public.order_items from anon, authenticated;
grant select on public.orders, public.order_items to authenticated;
grant update (status) on public.orders to authenticated;
grant all on public.orders, public.order_items to service_role;

revoke all on function public.place_order(text, text, text, jsonb, text, text, text) from public, anon, authenticated;
grant execute on function public.place_order(text, text, text, jsonb, text, text, text) to service_role;
revoke all on function public.order_status(uuid) from public;
grant execute on function public.order_status(uuid) to anon, authenticated, service_role;
