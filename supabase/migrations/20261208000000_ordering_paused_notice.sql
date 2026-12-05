-- Guests see a notice while a venue has paused ordering, instead of the Add buttons
-- disappearing without a word. ordering_paused is true only when the venue would
-- otherwise take orders (plan includes it, account online), so a venue whose plan
-- lacks ordering never shows the notice.
drop function public.outlet_features(text);
create function public.outlet_features(p_slug text)
returns table (feedback boolean, guest_list boolean, online boolean, ordering boolean, ordering_paused boolean)
language sql stable security definer set search_path = '' as $$
  select app.plan_allows(o.account_id, 'feedback'), app.plan_allows(o.account_id, 'guest_list'),
         app.account_online(o.account_id),
         app.plan_allows(o.account_id, 'ordering') and app.account_online(o.account_id) and not o.ordering_paused,
         app.plan_allows(o.account_id, 'ordering') and app.account_online(o.account_id) and o.ordering_paused
  from public.outlets o where o.slug = p_slug and o.deleted_at is null;
$$;
revoke all on function public.outlet_features(text) from public;
grant execute on function public.outlet_features(text) to anon, authenticated, service_role;
