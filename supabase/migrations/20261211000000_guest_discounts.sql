-- Guest discounts on table orders. Owner decisions (6 December 2026):
--   * a welcome offer: a discount on the first order for guests who give their mobile number;
--     staff confirm the number at the counter (guests pay there), so it starts "pending";
--   * coupon codes for events and seasons (percent or amount, dates, limits);
--   * on every plan, with a plan switch for GRWSURE staff and an on/off per offer.
-- One discount per order: the larger one when both apply. The number used for a discount is
-- separate from consent to hear about offers (India's DPDP Act: no bundled consent).
-- All amounts are worked out here; the browser only previews them.

-- ---- Plan switch ----------------------------------------------------------------------
alter table public.plans add column allows_discounts boolean not null default true;

create or replace function app.plan_allows(p_account uuid, p_feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case p_feature
      when 'feedback' then p.allows_feedback
      when 'guest_list' then p.allows_guest_list
      when 'monthly_report' then p.allows_monthly_report
      when 'ordering' then p.allows_ordering
      when 'discounts' then p.allows_discounts
    end
    from public.accounts a join public.plans p on p.id = a.plan_id
    where a.id = p_account and a.deleted_at is null and a.status not in ('suspended', 'cancelled')), false);
$$;

-- ---- Offers -----------------------------------------------------------------------------
-- One welcome offer per restaurant at most, and any number of coupons. Deleting an offer
-- keeps the orders that used it (they carry its name and amount).
create table public.discounts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  kind text not null check (kind in ('welcome', 'coupon')),
  -- What guests and staff see, for example "Welcome offer" or "Diwali special".
  name text not null check (length(trim(name)) between 1 and 60),
  code text check (code ~ '^[A-Z0-9]{3,20}$'),
  value_type text not null check (value_type in ('percent', 'amount')),
  value numeric(10, 2) not null check (value > 0),
  max_discount numeric(10, 2) check (max_discount > 0),
  min_order numeric(10, 2) not null default 0 check (min_order >= 0),
  -- Inclusive, in each venue's time zone. Blank: no limit.
  starts_on date,
  ends_on date,
  -- needs_phone: the guest must give a mobile number, and staff confirm it at the counter.
  needs_phone boolean not null default false,
  once_per_phone boolean not null default false,
  max_uses integer check (max_uses > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, account_id),
  check (value_type <> 'percent' or value <= 100),
  check ((kind = 'coupon') = (code is not null)),
  check (kind <> 'welcome' or (needs_phone and once_per_phone)),
  check (not once_per_phone or needs_phone),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create unique index discounts_one_welcome_idx on public.discounts (account_id) where kind = 'welcome';
create unique index discounts_code_idx on public.discounts (account_id, code) where code is not null;

alter table public.discounts enable row level security;
create policy discounts_member_read on public.discounts for select to authenticated using (app.can_edit(account_id));
create policy discounts_member_insert on public.discounts for insert to authenticated with check (app.can_edit(account_id));
create policy discounts_member_update on public.discounts for update to authenticated
  using (app.can_edit(account_id)) with check (app.can_edit(account_id));
create policy discounts_member_delete on public.discounts for delete to authenticated using (app.can_edit(account_id));
grant select, insert, update, delete on public.discounts to authenticated;
grant all on public.discounts to service_role;
create trigger touch before update on public.discounts for each row execute function app.touch();
create trigger audit after insert or update or delete on public.discounts for each row execute function app.audit();

-- ---- Orders carry their discount ------------------------------------------------------------
-- total is what the guest pays: subtotal less the discount while it is pending or applied.
-- The number is kept for staff to confirm; its hash keeps "once per number" working after a
-- guest asks to be forgotten and the number itself is erased.
alter table public.orders
  add column subtotal numeric(10, 2),
  add column discount_id uuid,
  add column discount_label text not null default '' check (length(discount_label) <= 90),
  add column discount_amount numeric(10, 2) not null default 0 check (discount_amount >= 0),
  add column discount_status text not null default 'none' check (discount_status in ('none', 'pending', 'applied', 'removed')),
  -- Why an offer the guest asked for was not given, for the guest and the staff.
  add column discount_note text not null default '' check (length(discount_note) <= 160),
  add column coupon_code text not null default '' check (coupon_code = '' or coupon_code ~ '^[A-Z0-9]{3,20}$'),
  add column guest_phone text check (guest_phone ~ '^\+[1-9][0-9]{7,14}$'),
  add column guest_phone_hash text check (guest_phone_hash ~ '^[0-9a-f]{64}$'),
  add foreign key (discount_id, account_id) references public.discounts (id, account_id) on delete set null (discount_id);
update public.orders set subtotal = total;
alter table public.orders
  alter column subtotal set not null,
  add constraint orders_subtotal_check check (subtotal >= 0 and discount_amount <= subtotal),
  add constraint orders_discount_none check (discount_status <> 'none' or (discount_amount = 0 and discount_label = '')),
  add constraint orders_total_matches check (
    total = subtotal - case when discount_status in ('pending', 'applied') then discount_amount else 0 end);
-- An order written without a subtotal (scripts, tests) has no discount: subtotal = total.
create function app.orders_subtotal_default() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.subtotal := coalesce(new.subtotal, new.total);
  return new;
end;
$$;
create trigger orders_subtotal_default before insert on public.orders
  for each row execute function app.orders_subtotal_default();
create index orders_discount_idx on public.orders (discount_id) where discount_id is not null;
create index orders_phone_hash_idx on public.orders (account_id, guest_phone_hash) where guest_phone_hash is not null;

create function app.phone_hash(p_account uuid, p_phone text) returns text
language sql immutable set search_path = '' as $$
  select case when p_phone is null then null
    else encode(sha256(convert_to(p_account::text || ':' || p_phone, 'UTF8')), 'hex') end;
$$;

-- Staff confirm or remove a discount (column grant below); the total follows. Staff may make
-- only these moves: pending → applied or removed, applied → removed, removed → applied. The
-- database's own functions (a guest changing their order) run as the owner and may set any.
create function app.orders_discount_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.discount_status is distinct from old.discount_status and current_user in ('authenticated', 'anon') then
    if old.discount_status = 'none' or new.discount_status = 'none'
       or (old.discount_status = 'pending' and new.discount_status not in ('applied', 'removed'))
       or (old.discount_status = 'applied' and new.discount_status <> 'removed')
       or (old.discount_status = 'removed' and new.discount_status <> 'applied') then
      raise exception 'This discount can''t be changed that way' using errcode = '42501';
    end if;
  end if;
  new.total := new.subtotal - case when new.discount_status in ('pending', 'applied') then new.discount_amount else 0 end;
  return new;
end;
$$;
create trigger orders_discount_status before update of discount_status on public.orders
  for each row execute function app.orders_discount_status();
grant update (discount_status) on public.orders to authenticated;

-- ---- Working out the discount -------------------------------------------------------------
create function app.discount_amount(p_value_type text, p_value numeric, p_max numeric, p_subtotal numeric) returns numeric
language sql immutable set search_path = '' as $$
  select least(
    case when p_value_type = 'percent' then round(p_subtotal * p_value / 100, 2) else p_value end,
    coalesce(p_max, p_subtotal), p_subtotal);
$$;

-- Picks the order's discount: the coupon the guest entered and/or the welcome offer for their
-- number; the larger wins (the coupon on a tie). Returns {id, label, amount, status, note}, or
-- {note} alone when nothing applies. With p_strict (placing an order) a coupon that can't be
-- used raises GR004 with the reason; otherwise (a guest changing their order) it is dropped
-- with a note. p_exclude is the order being changed, so it doesn't count against itself.
create function app.pick_discount(
  p_account uuid, p_timezone text, p_subtotal numeric, p_phone text, p_coupon text, p_strict boolean, p_exclude uuid
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone p_timezone)::date;
  v_hash text := app.phone_hash(p_account, p_phone);
  c public.discounts;
  w public.discounts;
  v_coupon numeric;
  v_welcome numeric;
  v_problem text;
  v_note text := '';
begin
  if not app.plan_allows(p_account, 'discounts') then
    if coalesce(p_coupon, '') <> '' and p_strict then
      raise exception 'Coupons aren''t available at this restaurant.' using errcode = 'GR004';
    end if;
    return '{}'::jsonb;
  end if;

  if coalesce(p_coupon, '') <> '' then
    -- Locked, so two guests can't both take the last use.
    select * into c from public.discounts
      where account_id = p_account and kind = 'coupon' and code = p_coupon for update;
    v_problem := case
      when not found or not c.is_active then 'This coupon code isn''t valid.'
      when c.starts_on is not null and v_today < c.starts_on then 'This coupon starts on ' || to_char(c.starts_on, 'FMDD Mon') || '.'
      when c.ends_on is not null and v_today > c.ends_on then 'This coupon has expired.'
      when p_subtotal < c.min_order then 'This coupon needs an order of at least ' || to_char(c.min_order, 'FM999999990.##') || '.'
      when c.needs_phone and p_phone is null then 'Please enter your mobile number to use this coupon.'
      when c.max_uses is not null and (select count(*) from public.orders o
        where o.discount_id = c.id and o.discount_status in ('pending', 'applied') and o.status <> 'cancelled'
          and o.id is distinct from p_exclude) >= c.max_uses then 'This coupon has been fully used.'
      when c.once_per_phone and exists (select 1 from public.orders o
        where o.account_id = p_account and o.guest_phone_hash = v_hash and o.discount_id = c.id
          and o.discount_status in ('pending', 'applied') and o.status <> 'cancelled'
          and o.id is distinct from p_exclude) then 'This coupon has already been used with this number.'
    end;
    if v_problem is not null then
      if p_strict then raise exception '%', v_problem using errcode = 'GR004'; end if;
      v_note := 'Coupon ' || p_coupon || ' no longer applies: ' || v_problem;
      c := null;
    else
      v_coupon := app.discount_amount(c.value_type, c.value, c.max_discount, p_subtotal);
    end if;
  end if;

  if p_phone is not null then
    select * into w from public.discounts
      where account_id = p_account and kind = 'welcome' and is_active
        and (starts_on is null or v_today >= starts_on) and (ends_on is null or v_today <= ends_on);
    if found then
      if p_subtotal < w.min_order then
        v_note := trim(v_note || ' ' || w.name || ' needs an order of at least ' || to_char(w.min_order, 'FM999999990.##') || '.');
        w := null;
      elsif exists (select 1 from public.orders o
          where o.account_id = p_account and o.guest_phone_hash = v_hash and o.discount_id = w.id
            and o.discount_status in ('pending', 'applied') and o.status <> 'cancelled'
            and o.id is distinct from p_exclude) then
        v_note := trim(v_note || ' ' || w.name || ' is for a first order and was already used with this number.');
        w := null;
      else
        v_welcome := app.discount_amount(w.value_type, w.value, w.max_discount, p_subtotal);
      end if;
    end if;
  end if;

  if c.id is not null and (w.id is null or v_coupon >= v_welcome) then
    return jsonb_build_object('id', c.id, 'label', c.name || ' (' || c.code || ')', 'amount', v_coupon,
      'status', case when c.needs_phone then 'pending' else 'applied' end, 'note', v_note);
  elsif w.id is not null then
    return jsonb_build_object('id', w.id, 'label', w.name, 'amount', v_welcome, 'status', 'pending', 'note', v_note);
  end if;
  return jsonb_build_object('note', v_note);
end;
$$;
revoke all on function app.pick_discount(uuid, text, numeric, text, text, boolean, uuid) from public;

-- ---- What the guest's order sheet needs -----------------------------------------------------
-- The welcome offer's terms (public: it is advertised to every guest), whether any coupon is
-- live, and whether the restaurant keeps an offers list. Coupons themselves stay private
-- until a guest enters a code.
create function public.order_offers(p_outlet_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'welcome', (select jsonb_build_object('name', d.name, 'value_type', d.value_type, 'value', d.value,
                  'max_discount', d.max_discount, 'min_order', d.min_order)
                from public.discounts d
                where d.account_id = o.account_id and d.kind = 'welcome' and d.is_active
                  and (d.starts_on is null or (now() at time zone o.timezone)::date >= d.starts_on)
                  and (d.ends_on is null or (now() at time zone o.timezone)::date <= d.ends_on)),
    'coupons', exists (select 1 from public.discounts d
                where d.account_id = o.account_id and d.kind = 'coupon' and d.is_active
                  and (d.ends_on is null or (now() at time zone o.timezone)::date <= d.ends_on)),
    'guest_list', app.plan_allows(o.account_id, 'guest_list'))
  from public.outlets o
  where o.slug = p_outlet_slug and o.deleted_at is null and app.plan_allows(o.account_id, 'discounts');
$$;

-- A coupon's terms for the guest's preview; raises GR004 with the reason it can't be used.
-- Per-number limits are checked when the order is placed.
create function public.check_coupon(p_outlet_slug text, p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  o public.outlets;
  c public.discounts;
  v_today date;
begin
  select * into o from public.outlets where slug = p_outlet_slug and deleted_at is null;
  if not found or not app.plan_allows(o.account_id, 'discounts') then
    raise exception 'Coupons aren''t available at this restaurant.' using errcode = 'GR004';
  end if;
  v_today := (now() at time zone o.timezone)::date;
  select * into c from public.discounts where account_id = o.account_id and kind = 'coupon' and code = upper(trim(coalesce(p_code, '')));
  if not found or not c.is_active then raise exception 'This coupon code isn''t valid.' using errcode = 'GR004'; end if;
  if c.starts_on is not null and v_today < c.starts_on then
    raise exception 'This coupon starts on %.', to_char(c.starts_on, 'FMDD Mon') using errcode = 'GR004';
  end if;
  if c.ends_on is not null and v_today > c.ends_on then raise exception 'This coupon has expired.' using errcode = 'GR004'; end if;
  if c.max_uses is not null and (select count(*) from public.orders x
      where x.discount_id = c.id and x.discount_status in ('pending', 'applied') and x.status <> 'cancelled') >= c.max_uses then
    raise exception 'This coupon has been fully used.' using errcode = 'GR004';
  end if;
  return jsonb_build_object('code', c.code, 'name', c.name, 'value_type', c.value_type, 'value', c.value,
    'max_discount', c.max_discount, 'min_order', c.min_order, 'needs_phone', c.needs_phone);
end;
$$;

-- ---- Placing an order, now with the guest's number, coupon and offers consent ---------------
-- Replaces the 7-argument version. The new arguments have defaults, so the app deployed
-- before this migration keeps working until the new app is live.
drop function public.place_order(text, text, text, jsonb, text, text, text);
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
  p_offers_consent text default null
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

  select coalesce(max(number), 0) + 1 into v_number from public.orders
    where outlet_id = o.id
      and created_at >= (date_trunc('day', now() at time zone o.timezone) at time zone o.timezone);

  insert into public.orders (account_id, outlet_id, menu_id, qr_link_id, number, table_label, guest_name, note,
    subtotal, total, discount_id, discount_label, discount_amount, discount_status, discount_note, coupon_code,
    guest_phone, guest_phone_hash, client_hash)
  values (o.account_id, o.id, m.id, q.id, v_number, left(q.label, 80),
    left(trim(coalesce(p_guest_name, '')), 60), left(trim(coalesce(p_note, '')), 300),
    v_subtotal, v_subtotal - coalesce((v_discount ->> 'amount')::numeric, 0),
    (v_discount ->> 'id')::uuid, coalesce(v_discount ->> 'label', ''), coalesce((v_discount ->> 'amount')::numeric, 0),
    coalesce(v_discount ->> 'status', 'none'), left(coalesce(v_discount ->> 'note', ''), 160), coalesce(v_coupon, ''),
    v_phone, app.phone_hash(o.account_id, v_phone), p_client_hash)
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

  return jsonb_build_object('order_id', v_id, 'number', v_number, 'status_token', v_token, 'reference', v_reference);
end;
$$;
revoke all on function public.place_order(text, text, text, jsonb, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.place_order(text, text, text, jsonb, text, text, text, text, text, text) to service_role;

-- Where a guest-list entry came from: feedback, or an order.
alter table public.guest_contacts add column first_order_id uuid,
  add foreign key (first_order_id, account_id) references public.orders (id, account_id) on delete set null (first_order_id);

-- A guest asking to be forgotten: deleting them from the list also erases their number from
-- the restaurant's orders (the hash stays, so a welcome offer can't be claimed again).
create function app.guest_contacts_forget() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Not while the whole account is being deleted (its orders go too).
  if exists (select 1 from public.accounts where id = old.account_id) then
    update public.orders set guest_phone = null where account_id = old.account_id and guest_phone = old.phone;
  end if;
  return old;
end;
$$;
create trigger guest_contacts_forget after delete on public.guest_contacts
  for each row execute function app.guest_contacts_forget();

-- ---- A guest changing their order: the discount is worked out again -------------------------
-- Same number and coupon as when placed. A coupon that has since ended is dropped with a note
-- rather than blocking the change. A discount staff already confirmed or removed keeps that
-- decision while it is the same offer.
create or replace function public.guest_change_order(p_token uuid, p_items jsonb, p_guest_name text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  o public.outlets;
  m public.menus;
  v_snapshot jsonb;
  v_priced jsonb;
  v_subtotal numeric;
  v_discount jsonb;
  v_status text;
  v_amount numeric;
begin
  -- Locking the order: staff accepting at the same moment wait, then see the changed order.
  select * into v_order from public.orders where status_token = p_token for update;
  if not found then raise exception 'This order could not be found.' using errcode = 'P0002'; end if;
  if v_order.status = 'cancelled' then
    raise exception 'This order was cancelled. Please place a new order.' using errcode = 'GR003';
  end if;
  if v_order.status <> 'new' then
    raise exception 'The restaurant has already accepted this order. Please ask the staff to change it.' using errcode = 'GR003';
  end if;
  select * into o from public.outlets where id = v_order.outlet_id;
  if not (app.plan_allows(o.account_id, 'ordering') and app.account_online(o.account_id)) or o.ordering_paused then
    raise exception 'Orders can''t be changed right now. Please ask the staff.' using errcode = '42501';
  end if;
  if v_order.guest_changes >= 10 then
    raise exception 'This order has been changed many times. Please ask the staff.' using errcode = '54000';
  end if;
  select * into m from public.menus
    where id = v_order.menu_id and deleted_at is null and published_version_id is not null;
  if not found then raise exception 'This menu doesn''t take orders right now. Please ask the staff.' using errcode = 'P0002'; end if;
  select snapshot into v_snapshot from public.menu_versions where id = m.published_version_id;

  v_priced := app.price_order_lines(v_order.account_id, v_snapshot, p_items);
  v_subtotal := (v_priced ->> 'total')::numeric;
  -- The number may have been erased at the guest's request: then no number-based offer.
  v_discount := app.pick_discount(v_order.account_id, o.timezone, v_subtotal, v_order.guest_phone,
    nullif(v_order.coupon_code, ''), false, v_order.id);
  v_amount := coalesce((v_discount ->> 'amount')::numeric, 0);
  v_status := coalesce(v_discount ->> 'status', 'none');
  if v_status <> 'none' and (v_discount ->> 'id')::uuid is not distinct from v_order.discount_id
     and v_order.discount_status in ('applied', 'removed') then
    v_status := v_order.discount_status;
  end if;

  delete from public.order_items where order_id = v_order.id;
  insert into public.order_items (order_id, position, account_id, dish_id, name, option_label, unit_price, quantity)
  select v_order.id, ordinality::smallint, v_order.account_id, (line ->> 'dish_id')::uuid, line ->> 'name', line ->> 'option',
         (line ->> 'price')::numeric, (line ->> 'quantity')::smallint
  from jsonb_array_elements(v_priced -> 'lines') with ordinality as l(line, ordinality);
  -- The status trigger works out total from these.
  update public.orders set
    subtotal = v_subtotal,
    discount_id = (v_discount ->> 'id')::uuid,
    discount_label = coalesce(v_discount ->> 'label', ''),
    discount_amount = v_amount,
    discount_status = v_status,
    discount_note = left(coalesce(v_discount ->> 'note', ''), 160),
    guest_name = left(trim(coalesce(p_guest_name, '')), 60),
    note = left(trim(coalesce(p_note, '')), 300),
    guest_changed_at = now(),
    guest_changes = guest_changes + 1
  where id = v_order.id;
  return public.order_status(p_token);
end;
$$;

-- ---- The guest's view adds the discount ------------------------------------------------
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
    'can_cancel', o.status = 'new',
    'can_change', o.status = 'new' and o.guest_changes < 10 and m.published_version_id is not null and m.deleted_at is null
      and not v.ordering_paused and app.plan_allows(o.account_id, 'ordering') and app.account_online(o.account_id),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'dish_id', i.dish_id, 'name', i.name, 'option', i.option_label, 'price', i.unit_price, 'quantity', i.quantity) order by i.position)
      from public.order_items i where i.order_id = o.id), '[]'::jsonb))
  from public.orders o
  join public.outlets v on v.id = o.outlet_id
  left join public.menus m on m.id = o.menu_id
  where o.status_token = p_token;
$$;

revoke all on function public.order_offers(text) from public, anon, authenticated;
grant execute on function public.order_offers(text) to service_role;
revoke all on function public.check_coupon(text, text) from public, anon, authenticated;
grant execute on function public.check_coupon(text, text) to service_role;
grant execute on function app.pick_discount(uuid, text, numeric, text, text, boolean, uuid) to service_role;
grant execute on function app.discount_amount(text, numeric, numeric, numeric), app.phone_hash(uuid, text) to service_role;

-- ---- For marketing: what each guest on the offers list has ordered ---------------------------
-- Only guests who agreed to the offers list (their consent wording says their orders here are
-- kept for this), matched by the number's hash, cancelled orders left out. Runs with the
-- caller's rights, so row-level security limits it to the restaurant's own team.
create function public.guest_insights(p_account uuid)
returns table (contact_id uuid, orders bigint, spent numeric, first_order_at timestamptz, last_order_at timestamptz, favourite text)
language sql stable security invoker set search_path = '' as $$
  select gc.id, count(o.id), coalesce(sum(o.total), 0), min(o.created_at), max(o.created_at),
    (select i.name from public.order_items i join public.orders x on x.id = i.order_id
      where x.account_id = gc.account_id and x.guest_phone_hash = app.phone_hash(gc.account_id, gc.phone) and x.status <> 'cancelled'
      group by i.name order by sum(i.quantity) desc, i.name limit 1)
  from public.guest_contacts gc
  left join public.orders o on o.account_id = gc.account_id
    and o.guest_phone_hash = app.phone_hash(gc.account_id, gc.phone) and o.status <> 'cancelled'
  where gc.account_id = p_account
  group by gc.id;
$$;
grant execute on function public.guest_insights(uuid) to authenticated, service_role;
grant execute on function app.phone_hash(uuid, text) to authenticated;

-- How each offer did: uses, discount given and sales (orders not cancelled, discount not removed).
create function public.discount_results(p_account uuid)
returns table (discount_id uuid, uses bigint, discount_given numeric, sales numeric)
language sql stable security invoker set search_path = '' as $$
  select o.discount_id, count(*), sum(o.discount_amount), sum(o.total)
  from public.orders o
  where o.account_id = p_account and o.discount_id is not null
    and o.discount_status in ('pending', 'applied') and o.status <> 'cancelled'
  group by o.discount_id;
$$;
grant execute on function public.discount_results(uuid) to authenticated, service_role;
