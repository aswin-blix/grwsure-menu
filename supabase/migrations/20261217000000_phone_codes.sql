-- Text-message codes for discount phone numbers (owner go-ahead, 6 December 2026, backlog
-- item 14; owner's choice: build it now, choose the SMS service later). Off until the website
-- has an SMS service configured; until then, and whenever a guest skips it, staff confirm the
-- number at the counter as before.
--
-- A guest asks for a code for their number; the website sends it. Only a hash of the code is
-- stored. A correct code gives a one-time token; the order placed with it has its number marked
-- checked and its discount applied at once (no counter check). Limits keep the SMS bill and
-- guessing in check: one code per number every 30 seconds and 3 per 15 minutes, 100 codes per
-- venue per hour, 5 tries per code, codes valid 10 minutes, tokens 30 minutes and used once.

create table public.phone_codes (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  outlet_id uuid not null references public.outlets (id) on delete cascade,
  phone_hash text not null check (phone_hash ~ '^[0-9a-f]{64}$'),
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  attempts smallint not null default 0,
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  token uuid unique,
  used_at timestamptz
);
create index phone_codes_phone_idx on public.phone_codes (outlet_id, phone_hash, created_at desc);
create index phone_codes_age_idx on public.phone_codes (created_at);
alter table public.phone_codes enable row level security;
-- No policies: the website (service role) alone, through the functions below.
revoke all on public.phone_codes from anon, authenticated;
grant select, insert, update, delete on public.phone_codes to service_role;

alter table public.orders add column phone_verified_at timestamptz;

create function app.code_hash(p_id uuid, p_code text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_id::text || ':' || p_code, 'UTF8')), 'hex');
$$;

-- A new code for p_phone (already in +91… form) at a venue taking orders. The website makes the
-- 6-digit code and sends it; it is stored hashed. Returns the code's id.
create function public.request_phone_code(p_outlet_slug text, p_phone text, p_code text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_outlet public.outlets;
  v_hash text;
  v_id uuid := gen_random_uuid();
begin
  if p_code !~ '^[0-9]{6}$' or p_phone !~ '^\+[0-9]{8,15}$' then
    raise exception 'Please enter a valid mobile number' using errcode = 'GR005';
  end if;
  select * into v_outlet from public.outlets where slug = p_outlet_slug and deleted_at is null;
  if not found or not app.plan_allows(v_outlet.account_id, 'ordering') or not app.account_online(v_outlet.account_id) then
    raise exception 'Codes can''t be sent here right now' using errcode = 'GR005';
  end if;
  v_hash := app.phone_hash(v_outlet.account_id, p_phone);
  -- Old codes are of no use to anyone.
  delete from public.phone_codes where created_at < now() - interval '1 day';
  if exists (select 1 from public.phone_codes where outlet_id = v_outlet.id and phone_hash = v_hash and created_at > now() - interval '30 seconds') then
    raise exception 'A code was just sent. Please wait half a minute before asking again' using errcode = 'GR005';
  end if;
  if (select count(*) from public.phone_codes where outlet_id = v_outlet.id and phone_hash = v_hash and created_at > now() - interval '15 minutes') >= 3 then
    raise exception 'Too many codes for this number. Please try again in 15 minutes, or ask the staff' using errcode = 'GR005';
  end if;
  if (select count(*) from public.phone_codes where outlet_id = v_outlet.id and created_at > now() - interval '1 hour') >= 100 then
    raise exception 'Codes are busy right now. Please order without one; the staff will check your number' using errcode = 'GR005';
  end if;
  insert into public.phone_codes (id, account_id, outlet_id, phone_hash, code_hash)
    values (v_id, v_outlet.account_id, v_outlet.id, v_hash, app.code_hash(v_id, p_code));
  return v_id;
end;
$$;

-- The website couldn't send the code: it doesn't count against the guest.
create function public.drop_phone_code(p_id uuid) returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.phone_codes where id = p_id and verified_at is null;
$$;

-- Check the code typed for p_phone against the latest code for that number at the venue.
-- Returns a one-time token for the order, or null when the code is wrong (the try is counted).
create function public.verify_phone_code(p_outlet_slug text, p_phone text, p_code text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_outlet public.outlets;
  v_code public.phone_codes;
  v_token uuid := gen_random_uuid();
begin
  select * into v_outlet from public.outlets where slug = p_outlet_slug and deleted_at is null;
  if not found then raise exception 'Please ask for a new code' using errcode = 'GR005'; end if;
  select * into v_code from public.phone_codes
    where outlet_id = v_outlet.id and phone_hash = app.phone_hash(v_outlet.account_id, p_phone)
    order by created_at desc limit 1 for update;
  if not found or v_code.verified_at is not null or v_code.created_at < now() - interval '10 minutes' or v_code.attempts >= 5 then
    raise exception 'This code has expired. Please ask for a new one' using errcode = 'GR005';
  end if;
  if coalesce(p_code, '') !~ '^[0-9]{6}$' or app.code_hash(v_code.id, p_code) <> v_code.code_hash then
    -- Counted, not raised: an error would undo the count.
    update public.phone_codes set attempts = attempts + 1 where id = v_code.id;
    return null;
  end if;
  update public.phone_codes set verified_at = now(), token = v_token where id = v_code.id;
  return v_token;
end;
$$;

-- After placing an order with a token: the token must be for this order's venue and number,
-- verified in the last 30 minutes and unused. The number is marked checked, and a discount
-- waiting for the counter check is applied. Returns whether it was accepted.
create function public.confirm_order_phone(p_order uuid, p_token uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_code uuid;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found or v_order.guest_phone_hash is null then return false; end if;
  update public.phone_codes set used_at = now()
    where token = p_token and used_at is null and verified_at > now() - interval '30 minutes'
      and outlet_id = v_order.outlet_id and phone_hash = v_order.guest_phone_hash
    returning id into v_code;
  if v_code is null then return false; end if;
  update public.orders set phone_verified_at = now(),
    discount_status = case when discount_status = 'pending' then 'applied' else discount_status end
    where id = p_order;
  return true;
end;
$$;
revoke all on function public.request_phone_code(text, text, text), public.drop_phone_code(uuid),
  public.verify_phone_code(text, text, text), public.confirm_order_phone(uuid, uuid) from public, anon, authenticated;
grant execute on function public.request_phone_code(text, text, text), public.drop_phone_code(uuid),
  public.verify_phone_code(text, text, text), public.confirm_order_phone(uuid, uuid) to service_role;

-- A different number is no longer the one checked; a checked number needs no counter check, so
-- a discount a changed order puts back to "pending" is applied.
create function app.orders_phone_checked() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.guest_phone_hash is distinct from old.guest_phone_hash then new.phone_verified_at := null; end if;
  if new.phone_verified_at is not null and new.discount_status = 'pending' then new.discount_status := 'applied'; end if;
  return new;
end;
$$;
create trigger orders_phone_checked before update of guest_phone_hash, discount_status, phone_verified_at on public.orders
  for each row execute function app.orders_phone_checked();

-- ---- The guest's view says whether the number was checked -----------------------------------------
create or replace function public.order_status(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'number', o.number, 'reference', o.reference, 'status', o.status, 'table_label', o.table_label,
    'guest_name', o.guest_name, 'note', o.note, 'total', o.total, 'currency', v.currency,
    'subtotal', o.subtotal, 'discount_label', o.discount_label, 'discount_amount', o.discount_amount,
    'discount_status', o.discount_status, 'discount_note', o.discount_note,
    -- Only the last digits: the link may be shared at the table.
    'phone_hint', case when o.guest_phone is null then '' else '•••• ' || right(o.guest_phone, 4) end,
    'phone_verified', o.phone_verified_at is not null,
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
