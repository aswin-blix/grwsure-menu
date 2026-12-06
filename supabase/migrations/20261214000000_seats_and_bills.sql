-- Seats and bills at a table. Owner request (6 December 2026): "each table can have 4 seats",
-- and parties sharing a table pay separately. Modelled on how Square, Toast and Mr Yum work:
-- one QR code per table; seats and a guest count on the table; every order on a bill (a
-- party), which the guest's phone keeps and friends join by an invite code; staff settle a
-- bill or the whole table.

-- ---- Seats -----------------------------------------------------------------------------------
alter table public.qr_links add column seats smallint check (seats between 1 and 50);

-- ---- Bills -----------------------------------------------------------------------------------
create table public.table_parties (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  outlet_id uuid not null,
  -- Held by the guests' phones and the invite code; never shown to staff.
  token uuid not null default gen_random_uuid() unique,
  -- How many guests, when the guest or staff said.
  guest_count smallint check (guest_count between 1 and 50),
  created_at timestamptz not null default now(),
  -- When its last open order was settled; later orders start a new bill.
  closed_at timestamptz,
  unique (id, account_id),
  foreign key (outlet_id, account_id) references public.outlets (id, account_id) on delete cascade
);
create index table_parties_outlet_idx on public.table_parties (outlet_id, created_at desc);

alter table public.table_parties enable row level security;
create policy table_parties_member_read on public.table_parties for select to authenticated using (app.can_edit(account_id));
create policy table_parties_member_guests on public.table_parties for update to authenticated
  using (app.can_edit(account_id)) with check (app.can_edit(account_id));
grant select (id, account_id, outlet_id, guest_count, created_at, closed_at) on public.table_parties to authenticated;
grant update (guest_count) on public.table_parties to authenticated;
grant all on public.table_parties to service_role;

alter table public.orders add column party_id uuid;
-- Orders placed before this: each its own bill, closed unless still open on a table today.
insert into public.table_parties (id, account_id, outlet_id, created_at, closed_at)
  select id, account_id, outlet_id, created_at,
    case when settled_at is not null or status = 'cancelled' or created_at <= now() - interval '18 hours'
      then coalesce(settled_at, now()) end
  from public.orders;
update public.orders set party_id = id;
alter table public.orders alter column party_id set not null,
  add foreign key (party_id, account_id) references public.table_parties (id, account_id);
create index orders_party_idx on public.orders (party_id);

-- An order added without one (by the restaurant's tools or tests) gets its own bill.
create function app.orders_party_default() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.party_id is null then
    insert into public.table_parties (account_id, outlet_id) values (new.account_id, new.outlet_id)
      returning id into new.party_id;
  end if;
  return new;
end;
$$;
create trigger orders_party_default before insert on public.orders
  for each row execute function app.orders_party_default();

-- A bill closes once its last open order is settled. Cancelling doesn't close it.
create function app.orders_close_party() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.table_parties p set closed_at = now()
    where p.id = new.party_id and p.closed_at is null
      and not exists (select 1 from public.orders o
        where o.party_id = p.id and o.settled_at is null and o.status <> 'cancelled');
  return null;
end;
$$;
create trigger orders_close_party after update of settled_at on public.orders
  for each row when (new.settled_at is not null and old.settled_at is null)
  execute function app.orders_close_party();

-- ---- Placing an order on a bill ----------------------------------------------------------------
-- Replaces the 10-argument version; the new arguments have defaults, so the app deployed
-- before this migration keeps working until the new app is live.
drop function public.place_order(text, text, text, jsonb, text, text, text, text, text, text);
create function public.place_order(
  p_outlet_slug text,
  p_menu_slug text,
  p_qr_code text,
  p_items jsonb,
  p_guest_name text,
  p_note text,
  p_client_hash text,
  p_phone text default null,
  p_coupon text default null,
  p_offers_consent text default null,
  p_party uuid default null,
  p_guest_count integer default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.outlets;
  q public.qr_links;
  m public.menus;
  v_snapshot jsonb;
  v_priced jsonb;
  v_subtotal numeric;
  v_phone text := nullif(trim(coalesce(p_phone, '')), '');
  v_coupon text := upper(nullif(trim(coalesce(p_coupon, '')), ''));
  v_discount jsonb;
  v_number integer;
  v_id uuid;
  v_token uuid;
  v_reference text;
  v_party public.table_parties;
  v_guests smallint := case when p_guest_count between 1 and 50 then p_guest_count end;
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
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Please check the mobile number.' using errcode = '22023';
  end if;
  if v_coupon is not null and v_coupon !~ '^[A-Z0-9]{3,20}$' then
    raise exception 'This coupon code isn''t valid.' using errcode = 'GR004';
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

  v_priced := app.price_order_lines(o.account_id, v_snapshot, p_items);
  v_subtotal := (v_priced ->> 'total')::numeric;
  v_discount := app.pick_discount(o.account_id, o.timezone, v_subtotal, v_phone, v_coupon, true, null);

  -- The bill: the one the guest's phone (or the friend who invited them) holds, while it is
  -- open at this venue; otherwise a new one. A guest count is kept only for a new bill, or a
  -- bill that has none yet.
  if p_party is not null then
    select * into v_party from public.table_parties
      where token = p_party and outlet_id = o.id and closed_at is null and created_at > now() - interval '18 hours'
      for update;
  end if;
  if v_party.id is null then
    insert into public.table_parties (account_id, outlet_id, guest_count) values (o.account_id, o.id, v_guests)
      returning * into v_party;
  elsif v_party.guest_count is null and v_guests is not null then
    update public.table_parties set guest_count = v_guests where id = v_party.id;
  end if;

  select coalesce(max(number), 0) + 1 into v_number from public.orders
    where outlet_id = o.id
      and created_at >= (date_trunc('day', now() at time zone o.timezone) at time zone o.timezone);

  insert into public.orders (account_id, outlet_id, menu_id, qr_link_id, number, table_label, guest_name, note,
    subtotal, total, discount_id, discount_label, discount_amount, discount_status, discount_note, coupon_code,
    guest_phone, guest_phone_hash, client_hash, party_id)
  values (o.account_id, o.id, m.id, q.id, v_number, left(q.label, 80),
    left(trim(coalesce(p_guest_name, '')), 60), left(trim(coalesce(p_note, '')), 300),
    v_subtotal, v_subtotal - coalesce((v_discount ->> 'amount')::numeric, 0),
    (v_discount ->> 'id')::uuid, coalesce(v_discount ->> 'label', ''), coalesce((v_discount ->> 'amount')::numeric, 0),
    coalesce(v_discount ->> 'status', 'none'), left(coalesce(v_discount ->> 'note', ''), 160), coalesce(v_coupon, ''),
    v_phone, app.phone_hash(o.account_id, v_phone), p_client_hash, v_party.id)
  returning id, status_token, reference into v_id, v_token, v_reference;

  insert into public.order_items (order_id, position, account_id, dish_id, name, option_label, unit_price, quantity)
  select v_id, ordinality::smallint, o.account_id, (line ->> 'dish_id')::uuid, line ->> 'name', line ->> 'option',
         (line ->> 'price')::numeric, (line ->> 'quantity')::smallint
  from jsonb_array_elements(v_priced -> 'lines') with ordinality as l(line, ordinality);

  -- The offers list: only with its own consent, and only on plans with a guest list.
  if v_phone is not null and nullif(trim(coalesce(p_offers_consent, '')), '') is not null
     and app.plan_allows(o.account_id, 'guest_list') then
    insert into public.guest_contacts as gc (account_id, name, phone, consent_text, first_order_id)
    values (o.account_id, left(trim(coalesce(p_guest_name, '')), 80), v_phone, p_offers_consent, v_id)
    on conflict (account_id, phone) do update
      set name = case when excluded.name <> '' then excluded.name else gc.name end,
          consent_text = excluded.consent_text, consented_at = now(), unsubscribed_at = null;
  end if;

  return jsonb_build_object('order_id', v_id, 'number', v_number, 'status_token', v_token, 'reference', v_reference,
    'party_token', v_party.token);
end;
$$;
revoke all on function public.place_order(text, text, text, jsonb, text, text, text, text, text, text, uuid, integer) from public, anon, authenticated;
grant execute on function public.place_order(text, text, text, jsonb, text, text, text, text, text, text, uuid, integer) to service_role;

-- ---- The guest's view adds their bill ------------------------------------------------------------
create or replace function public.order_status(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'number', o.number, 'reference', o.reference, 'status', o.status, 'table_label', o.table_label,
    'guest_name', o.guest_name, 'note', o.note, 'total', o.total, 'currency', v.currency,
    'subtotal', o.subtotal, 'discount_label', o.discount_label, 'discount_amount', o.discount_amount,
    'discount_status', o.discount_status, 'discount_note', o.discount_note,
    -- Only the last digits: the link may be shared at the table.
    'phone_hint', case when o.guest_phone is null then '' else '•••• ' || right(o.guest_phone, 4) end,
    'created_at', o.created_at, 'updated_at', o.updated_at, 'cancelled_by', o.cancelled_by, 'guest_changed_at', o.guest_changed_at,
    'outlet_name', v.name, 'outlet_slug', v.slug, 'menu_slug', m.slug,
    -- The bill this order is on: friends at the table can add to it while it is open.
    'party_token', p.token, 'party_open', p.closed_at is null and p.created_at > now() - interval '18 hours',
    'party_guests', p.guest_count,
    'party_orders', (select count(*) from public.orders po where po.party_id = p.id and po.status <> 'cancelled'),
    'party_total', (select coalesce(sum(po.total), 0) from public.orders po where po.party_id = p.id and po.status <> 'cancelled'),
    'table_code', (select q.code from public.qr_links q where q.id = o.qr_link_id and q.is_active and q.is_table),
    'can_cancel', o.status = 'new',
    'can_change', o.status = 'new' and o.guest_changes < 10 and m.published_version_id is not null and m.deleted_at is null
      and not v.ordering_paused and app.plan_allows(o.account_id, 'ordering') and app.account_online(o.account_id),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'dish_id', i.dish_id, 'name', i.name, 'option', i.option_label, 'price', i.unit_price, 'quantity', i.quantity) order by i.position)
      from public.order_items i where i.order_id = o.id), '[]'::jsonb))
  from public.orders o
  join public.outlets v on v.id = o.outlet_id
  left join public.menus m on m.id = o.menu_id
  left join public.table_parties p on p.id = o.party_id
  where o.status_token = p_token;
$$;

-- For a friend opening an invite: whose bill, at which table, and whether it is still open.
-- Only the first name the host gave; service role only (the guest app asks on their behalf).
create function public.party_invite(p_outlet_slug text, p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'open', p.closed_at is null and p.created_at > now() - interval '18 hours',
    'host', coalesce((select nullif(split_part(o.guest_name, ' ', 1), '') from public.orders o
      where o.party_id = p.id and o.guest_name <> '' order by o.created_at limit 1), ''),
    'table_label', coalesce((select o.table_label from public.orders o
      where o.party_id = p.id and o.status <> 'cancelled' order by o.created_at desc limit 1), ''))
  from public.table_parties p
  join public.outlets v on v.id = p.outlet_id
  where p.token = p_token and v.slug = p_outlet_slug and v.deleted_at is null;
$$;
revoke all on function public.party_invite(text, uuid) from public, anon, authenticated;
grant execute on function public.party_invite(text, uuid) to service_role;

-- ---- The report by table adds guests and spend per guest ---------------------------------------
-- A bill counts its guests once per table it ate at; spend per guest uses only bills with a
-- guest count.
drop function public.table_report(uuid, integer);
create function public.table_report(p_account uuid, p_days integer)
returns table (qr_link_id uuid, outlet_id uuid, label text, orders bigint, sales numeric, average numeric,
  last_order_at timestamptz, bills bigint, guests bigint, per_guest numeric)
language sql stable security invoker set search_path = '' as $$
  with by_bill as (
    select o.qr_link_id, o.outlet_id, case when o.qr_link_id is null then o.table_label end as loose_label,
      o.party_id, max(o.table_label) as table_label, count(*) as orders, sum(o.total) as sales,
      max(o.created_at) as last_order_at, max(p.guest_count) as guest_count
    from public.orders o
    join public.table_parties p on p.id = o.party_id
    where o.account_id = p_account and o.status <> 'cancelled'
      and o.created_at > now() - make_interval(days => least(greatest(p_days, 1), 366))
    group by o.qr_link_id, o.outlet_id, loose_label, o.party_id)
  select b.qr_link_id, b.outlet_id,
    coalesce(max(q.label), max(b.table_label)) as label,
    sum(b.orders)::bigint, sum(b.sales), round(sum(b.sales) / sum(b.orders), 2), max(b.last_order_at),
    count(*), coalesce(sum(b.guest_count), 0)::bigint,
    round(sum(b.sales) filter (where b.guest_count is not null) / nullif(sum(b.guest_count), 0), 2)
  from by_bill b
  left join public.qr_links q on q.id = b.qr_link_id
  group by b.qr_link_id, b.outlet_id, b.loose_label;
$$;
grant execute on function public.table_report(uuid, integer) to authenticated;
