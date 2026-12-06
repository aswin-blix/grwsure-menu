-- Guests change or cancel their own order while it is still new, and every order gets a
-- lasting reference. Owner decision (6 December 2026): a guest may change or cancel until the
-- restaurant accepts the order; after that, the staff do it. The daily number (#1, #2, ...)
-- starts again each day, so orders also get a reference such as GR-7K3M9Q that never repeats.

-- ---- Columns -----------------------------------------------------------------------
alter table public.orders
  add column reference text,
  -- Who cancelled: the guest from their order page, or the restaurant from the admin.
  add column cancelled_by text check (cancelled_by in ('guest', 'restaurant')),
  add column guest_changed_at timestamptz,
  add column guest_changes smallint not null default 0 check (guest_changes between 0 and 10);

-- A reference staff can read out: GR- and six characters without look-alikes (about 900
-- million combinations), retried until unused.
create function app.new_order_reference() returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_ref text;
begin
  loop
    v_ref := 'GR-';
    for i in 1..6 loop
      v_ref := v_ref || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::integer, 1);
    end loop;
    exit when not exists (select 1 from public.orders where reference = v_ref);
  end loop;
  return v_ref;
end;
$$;
revoke all on function app.new_order_reference() from public;

update public.orders set reference = app.new_order_reference() where reference is null;
alter table public.orders
  alter column reference set default app.new_order_reference(),
  alter column reference set not null,
  add constraint orders_reference_format check (reference ~ '^GR-[A-Z2-9]{6}$');
create unique index orders_reference_idx on public.orders (reference);

-- Orders already cancelled were cancelled by the restaurant (guests couldn't before).
update public.orders set cancelled_by = 'restaurant' where status = 'cancelled';

-- Staff change only the status (column grant); this keeps cancelled_by in step with it.
create function app.orders_cancelled_by() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    new.cancelled_by := coalesce(new.cancelled_by, 'restaurant');
  elsif new.status <> 'cancelled' then
    new.cancelled_by := null;
  end if;
  return new;
end;
$$;
create trigger orders_cancelled_by before update of status on public.orders
  for each row execute function app.orders_cancelled_by();

-- ---- Pricing, shared by placing and changing an order --------------------------------
-- Checks p_items ([{"dish_id", "option", "quantity"}]) against the published menu snapshot
-- and returns {"lines": [...], "total": n}. Raises with a reason a guest can be shown
-- (22023 bad input, GR002 a dish can't be ordered). Moved here unchanged from place_order.
create function app.price_order_lines(p_account uuid, p_snapshot jsonb, p_items jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_item jsonb;
  v_dish jsonb;
  v_option jsonb;
  v_label text;
  v_price numeric;
  v_qty integer;
  v_total numeric := 0;
  v_count integer := 0;
  v_lines jsonb := '[]'::jsonb;
begin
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
    v_dish := null;
    select d into v_dish
      from jsonb_array_elements(coalesce(p_snapshot -> 'categories', '[]'::jsonb)) c,
           jsonb_array_elements(coalesce(c -> 'dishes', '[]'::jsonb)) d
      where d ->> 'id' = v_item ->> 'dish_id'
      limit 1;
    if v_dish is null then
      raise exception 'A dish in your order is no longer on the menu. Please check your order.' using errcode = 'GR002';
    end if;
    if not exists (select 1 from public.dishes where id = (v_dish ->> 'id')::uuid and account_id = p_account and deleted_at is null) then
      raise exception '% is no longer on the menu.', v_dish ->> 'name' using errcode = 'GR002';
    end if;
    if exists (select 1 from public.sold_out where dish_id = (v_dish ->> 'id')::uuid) then
      raise exception '% is sold out. Please remove it from your order.', v_dish ->> 'name' using errcode = 'GR002';
    end if;

    v_label := '';
    v_price := null;
    v_option := null;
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
  return jsonb_build_object('lines', v_lines, 'total', v_total);
end;
$$;
revoke all on function app.price_order_lines(uuid, jsonb, jsonb) from public;

-- ---- Placing an order: as before, priced by the shared function, and returns the reference.
create or replace function public.place_order(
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
  v_priced jsonb;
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

  select coalesce(max(number), 0) + 1 into v_number from public.orders
    where outlet_id = o.id
      and created_at >= (date_trunc('day', now() at time zone o.timezone) at time zone o.timezone);

  insert into public.orders (account_id, outlet_id, menu_id, qr_link_id, number, table_label, guest_name, note, total, client_hash)
  values (o.account_id, o.id, m.id, q.id, v_number, left(q.label, 80),
          left(trim(coalesce(p_guest_name, '')), 60), left(trim(coalesce(p_note, '')), 300), (v_priced ->> 'total')::numeric, p_client_hash)
  returning id, status_token, reference into v_id, v_token, v_reference;

  insert into public.order_items (order_id, position, account_id, dish_id, name, option_label, unit_price, quantity)
  select v_id, ordinality::smallint, o.account_id, (line ->> 'dish_id')::uuid, line ->> 'name', line ->> 'option',
         (line ->> 'price')::numeric, (line ->> 'quantity')::smallint
  from jsonb_array_elements(v_priced -> 'lines') with ordinality as l(line, ordinality);

  return jsonb_build_object('order_id', v_id, 'number', v_number, 'status_token', v_token, 'reference', v_reference);
end;
$$;

-- ---- The guest's view of one order ----------------------------------------------------
-- Adds the reference, who cancelled, when the guest changed it, the name, each line's dish
-- and size (to reopen it as a basket), and what the guest may still do.
create or replace function public.order_status(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'number', o.number, 'reference', o.reference, 'status', o.status, 'table_label', o.table_label,
    'guest_name', o.guest_name, 'note', o.note, 'total', o.total, 'currency', v.currency,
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

-- ---- Guest actions, by the order's private link -----------------------------------------
-- Both raise with a reason a guest can be shown: P0002 unknown order · GR003 already accepted
-- or cancelled · 42501 ordering not available now · 54000 changed too often · plus the
-- pricing errors above. Both return the new order_status().

create function public.guest_cancel_order(p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where status_token = p_token for update;
  if not found then raise exception 'This order could not be found.' using errcode = 'P0002'; end if;
  if v_order.status = 'cancelled' then return public.order_status(p_token); end if;
  if v_order.status <> 'new' then
    raise exception 'The restaurant has already accepted this order. Please ask the staff to cancel it.' using errcode = 'GR003';
  end if;
  update public.orders set status = 'cancelled', cancelled_by = 'guest' where id = v_order.id;
  return public.order_status(p_token);
end;
$$;

create function public.guest_change_order(p_token uuid, p_items jsonb, p_guest_name text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  o public.outlets;
  m public.menus;
  v_snapshot jsonb;
  v_priced jsonb;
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

  delete from public.order_items where order_id = v_order.id;
  insert into public.order_items (order_id, position, account_id, dish_id, name, option_label, unit_price, quantity)
  select v_order.id, ordinality::smallint, v_order.account_id, (line ->> 'dish_id')::uuid, line ->> 'name', line ->> 'option',
         (line ->> 'price')::numeric, (line ->> 'quantity')::smallint
  from jsonb_array_elements(v_priced -> 'lines') with ordinality as l(line, ordinality);
  update public.orders set
    total = (v_priced ->> 'total')::numeric,
    guest_name = left(trim(coalesce(p_guest_name, '')), 60),
    note = left(trim(coalesce(p_note, '')), 300),
    guest_changed_at = now(),
    guest_changes = guest_changes + 1
  where id = v_order.id;
  return public.order_status(p_token);
end;
$$;

revoke all on function public.guest_cancel_order(uuid) from public, anon, authenticated;
grant execute on function public.guest_cancel_order(uuid) to service_role;
revoke all on function public.guest_change_order(uuid, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.guest_change_order(uuid, jsonb, text, text) to service_role;
grant execute on function app.price_order_lines(uuid, jsonb, jsonb) to service_role;
grant execute on function app.new_order_reference() to service_role;
