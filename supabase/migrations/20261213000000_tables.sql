-- Tables: a live board with each table's running bill, settling it when the guests pay,
-- moving an order to another table, and a report by table. Owner request (6 December 2026).
-- A table is a QR code of a venue marked as being on a table (most codes are; a poster at
-- the entrance or a room-service card is not).

alter table public.qr_links add column is_table boolean not null default true;
-- The "Menu" code made automatically with each venue is for the entrance, not a table.
update public.qr_links set is_table = false where label = 'Menu';

alter table public.orders
  -- When the table's bill was paid; the board then shows the table free again.
  add column settled_at timestamptz,
  -- The table the order was placed from, when staff moved it to another.
  add column table_moved_from text not null default '' check (length(table_moved_from) <= 80);
create index orders_open_table_idx on public.orders (qr_link_id, created_at) where settled_at is null;

-- Staff move an order to another table of the same venue; the label follows the code, and the
-- first label is kept. Staff mark a bill settled; the time is the database's.
create function app.orders_table_rules() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_label text;
begin
  if new.qr_link_id is distinct from old.qr_link_id then
    if new.qr_link_id is null then
      -- Deleting a QR code leaves its orders without one (they keep their label); staff can't.
      if current_user in ('authenticated', 'anon') then
        raise exception 'Please choose a table' using errcode = '42501';
      end if;
      return new;
    end if;
    select label into v_label from public.qr_links
      where id = new.qr_link_id and outlet_id = new.outlet_id and account_id = new.account_id;
    if not found then
      raise exception 'That table belongs to another venue' using errcode = '42501';
    end if;
    if old.table_moved_from = '' then new.table_moved_from := old.table_label; end if;
    new.table_label := left(v_label, 80);
    -- Moved back where it started: no longer "moved".
    if new.table_moved_from = new.table_label then new.table_moved_from := ''; end if;
  end if;
  if new.settled_at is not null and old.settled_at is null then
    new.settled_at := now();
  end if;
  return new;
end;
$$;
create trigger orders_table_rules before update of qr_link_id, settled_at on public.orders
  for each row execute function app.orders_table_rules();
grant update (qr_link_id, settled_at) on public.orders to authenticated;

-- Settle a table's bill: its open orders (last 18 hours, not cancelled), or only p_orders when
-- two parties share a table and pay separately. Refused while one of those orders is still new
-- (the kitchen hasn't seen it) or a discount waits to be confirmed, so the bill is right.
-- Orders being prepared are marked served. Runs with the caller's rights. Returns {orders, total}.
create function public.settle_table(p_account uuid, p_qr_link uuid, p_orders uuid[] default null) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_blocking public.orders;
  v_count integer;
  v_total numeric;
begin
  if p_orders is not null and cardinality(p_orders) = 0 then
    raise exception 'Tick the orders being paid' using errcode = '42501';
  end if;
  select * into v_blocking from public.orders
    where account_id = p_account and qr_link_id = p_qr_link and settled_at is null and status <> 'cancelled'
      and created_at > now() - interval '18 hours' and (p_orders is null or id = any(p_orders))
      and (status = 'new' or discount_status = 'pending')
    order by number limit 1;
  if found then
    if v_blocking.status = 'new' then
      raise exception 'Order #% is still new. Accept or cancel it first', v_blocking.number using errcode = '42501';
    end if;
    raise exception 'Confirm or remove the discount on order #% first', v_blocking.number using errcode = '42501';
  end if;
  update public.orders set status = 'served'
    where account_id = p_account and qr_link_id = p_qr_link and settled_at is null and status = 'accepted'
      and created_at > now() - interval '18 hours' and (p_orders is null or id = any(p_orders));
  with settled as (
    update public.orders set settled_at = now()
    where account_id = p_account and qr_link_id = p_qr_link and settled_at is null and status <> 'cancelled'
      and created_at > now() - interval '18 hours' and (p_orders is null or id = any(p_orders))
    returning total)
  select count(*), coalesce(sum(total), 0) into v_count, v_total from settled;
  if v_count = 0 then raise exception 'This table has no open bill' using errcode = '42501'; end if;
  return jsonb_build_object('orders', v_count, 'total', v_total);
end;
$$;
grant execute on function public.settle_table(uuid, uuid, uuid[]) to authenticated;

-- Orders and sales by table over the last p_days (1 to 366), cancelled orders left out. Rows
-- whose code was deleted are grouped by the label they had. Runs with the caller's rights.
create function public.table_report(p_account uuid, p_days integer)
returns table (qr_link_id uuid, outlet_id uuid, label text, orders bigint, sales numeric, average numeric, last_order_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select o.qr_link_id, o.outlet_id,
    coalesce(max(q.label), max(o.table_label)) as label,
    count(*), sum(o.total), round(avg(o.total), 2), max(o.created_at)
  from public.orders o
  left join public.qr_links q on q.id = o.qr_link_id
  where o.account_id = p_account and o.status <> 'cancelled'
    and o.created_at > now() - make_interval(days => least(greatest(p_days, 1), 366))
  group by o.qr_link_id, o.outlet_id, case when o.qr_link_id is null then o.table_label end;
$$;
grant execute on function public.table_report(uuid, integer) to authenticated;
