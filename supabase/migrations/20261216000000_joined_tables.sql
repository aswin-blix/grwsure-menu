-- Joining tables for a big group (owner go-ahead, 6 December 2026, backlog item 13). Staff join
-- tables on the board; the group shows as one table with all its orders and seats, and is
-- settled as one. Owner's choice: the tables separate by themselves once the group has paid
-- (staff can also separate them earlier).
--
-- A table joined to another points at the group's lead table. Groups are one level deep: the
-- lead points nowhere, every other table of the group points at it.

alter table public.qr_links add column joined_to uuid references public.qr_links (id) on delete set null;
create index qr_links_joined_idx on public.qr_links (joined_to) where joined_to is not null;

-- Only tables of the same venue, never itself, never a chain.
create function app.qr_links_join_rules() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_lead public.qr_links;
begin
  -- A code switched off or marked "not a table" leaves its group (see the after trigger for leads).
  if not new.is_table or not new.is_active then new.joined_to := null; end if;
  if new.joined_to is null then return new; end if;
  if new.joined_to = new.id then raise exception 'A table can''t be joined to itself' using errcode = '23514'; end if;
  select * into v_lead from public.qr_links where id = new.joined_to;
  if v_lead.outlet_id is distinct from new.outlet_id or v_lead.account_id is distinct from new.account_id then
    raise exception 'Tables can be joined only within one venue' using errcode = '42501';
  end if;
  if not v_lead.is_table or v_lead.joined_to is not null then
    raise exception 'Join to the group''s first table' using errcode = '23514';
  end if;
  if exists (select 1 from public.qr_links where joined_to = new.id) then
    raise exception 'This table leads a group: separate it first' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger qr_links_join_rules before insert or update of joined_to, is_table, is_active, outlet_id on public.qr_links
  for each row execute function app.qr_links_join_rules();

-- A lead switched off or marked "not a table": its group separates.
create function app.qr_links_leave_group() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.qr_links set joined_to = null where joined_to = new.id;
  return null;
end;
$$;
create trigger qr_links_leave_group after update of is_table, is_active on public.qr_links
  for each row when (not new.is_table or not new.is_active) execute function app.qr_links_leave_group();

-- Join p_tables to p_lead (all of one venue). A table that leads a group brings its group
-- along. Runs with the caller's rights. Returns how many tables the group has now.
create function public.join_tables(p_account uuid, p_lead uuid, p_tables uuid[]) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_lead public.qr_links;
  v_count integer;
begin
  select * into v_lead from public.qr_links where id = p_lead and account_id = p_account and is_table and is_active;
  if not found then raise exception 'That table no longer exists' using errcode = '42501'; end if;
  if p_tables is null or cardinality(array_remove(p_tables, p_lead)) = 0 then
    raise exception 'Tick the tables to join' using errcode = '23514';
  end if;
  if (select count(*) from public.qr_links where id = any(p_tables) and id <> p_lead
        and account_id = p_account and outlet_id = v_lead.outlet_id and is_table and is_active)
     <> cardinality(array_remove(p_tables, p_lead)) then
    raise exception 'Tables can be joined only within one venue' using errcode = '42501';
  end if;
  -- The lead may itself have been part of another group: it now leads.
  update public.qr_links set joined_to = null where id = p_lead and joined_to is not null;
  -- Members of the tables being joined come along, then the tables themselves.
  update public.qr_links set joined_to = p_lead
    where account_id = p_account and joined_to = any(p_tables) and id <> p_lead;
  update public.qr_links set joined_to = p_lead
    where account_id = p_account and id = any(p_tables) and id <> p_lead;
  select count(*) + 1 into v_count from public.qr_links where joined_to = p_lead;
  return v_count;
end;
$$;

-- Separate a group (p_table may be any of its tables). Returns how many tables were freed.
create function public.separate_tables(p_account uuid, p_table uuid) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_lead uuid;
  v_count integer;
begin
  select coalesce(joined_to, id) into v_lead from public.qr_links where id = p_table and account_id = p_account;
  if v_lead is null then raise exception 'That table no longer exists' using errcode = '42501'; end if;
  with freed as (update public.qr_links set joined_to = null where account_id = p_account and joined_to = v_lead returning 1)
  select count(*) into v_count from freed;
  return v_count;
end;
$$;
grant execute on function public.join_tables(uuid, uuid, uuid[]), public.separate_tables(uuid, uuid) to authenticated;

-- Settling now covers the whole group of p_qr_link (whichever of its tables is named), and the
-- group separates once none of its orders is left to pay.
create or replace function public.settle_table(p_account uuid, p_qr_link uuid, p_orders uuid[] default null) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_lead uuid;
  v_group uuid[];
  v_blocking public.orders;
  v_count integer;
  v_total numeric;
begin
  if p_orders is not null and cardinality(p_orders) = 0 then
    raise exception 'Tick the orders being paid' using errcode = '42501';
  end if;
  select coalesce(joined_to, id) into v_lead from public.qr_links where id = p_qr_link and account_id = p_account;
  v_lead := coalesce(v_lead, p_qr_link);
  select array_agg(id) into v_group from public.qr_links where account_id = p_account and (id = v_lead or joined_to = v_lead);
  v_group := coalesce(v_group, array[p_qr_link]);

  select * into v_blocking from public.orders
    where account_id = p_account and qr_link_id = any(v_group) and settled_at is null and status <> 'cancelled'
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
    where account_id = p_account and qr_link_id = any(v_group) and settled_at is null and status = 'accepted'
      and created_at > now() - interval '18 hours' and (p_orders is null or id = any(p_orders));
  with settled as (
    update public.orders set settled_at = now()
    where account_id = p_account and qr_link_id = any(v_group) and settled_at is null and status <> 'cancelled'
      and created_at > now() - interval '18 hours' and (p_orders is null or id = any(p_orders))
    returning total)
  select count(*), coalesce(sum(total), 0) into v_count, v_total from settled;
  if v_count = 0 then raise exception 'This table has no open bill' using errcode = '42501'; end if;

  -- The group has paid: its tables are free on their own again.
  if not exists (select 1 from public.orders
      where account_id = p_account and qr_link_id = any(v_group) and settled_at is null and status <> 'cancelled'
        and created_at > now() - interval '18 hours') then
    update public.qr_links set joined_to = null where account_id = p_account and joined_to = v_lead;
  end if;
  return jsonb_build_object('orders', v_count, 'total', v_total);
end;
$$;
grant execute on function public.settle_table(uuid, uuid, uuid[]) to authenticated;
