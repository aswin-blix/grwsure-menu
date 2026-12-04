-- Dish photos in Supabase Storage.
-- Files live in the public bucket "dish-photos" at <account_id>/<dish_id>/<file>.
-- Anyone can view a photo by its address (guest menus show them); only the account's
-- team and staff can add, replace or remove files under that account's folder.
-- dishes.image_path holds either such a storage path (same account only) or, for the
-- JSON demo, a site path under /images/menu/.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dish-photos', 'dish-photos', true, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- The account that owns a photo path, or null when the path is not <uuid>/<uuid>/<file>.
create function app.photo_account(p_name text) returns uuid
language sql immutable set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-z0-9-]{1,64}\.(webp|jpg|png)$'
    then split_part(p_name, '/', 1)::uuid end;
$$;
revoke all on function app.photo_account(text) from public;
grant execute on function app.photo_account(text) to authenticated, service_role;

create policy dish_photos_member_read on storage.objects for select to authenticated
  using (bucket_id = 'dish-photos' and app.can_edit(app.photo_account(name)));
create policy dish_photos_member_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'dish-photos' and app.can_edit(app.photo_account(name)));
create policy dish_photos_member_update on storage.objects for update to authenticated
  using (bucket_id = 'dish-photos' and app.can_edit(app.photo_account(name)))
  with check (bucket_id = 'dish-photos' and app.can_edit(app.photo_account(name)));
create policy dish_photos_member_delete on storage.objects for delete to authenticated
  using (bucket_id = 'dish-photos' and app.can_edit(app.photo_account(name)));

-- A dish can only show its own account's photos (or a demo site image).
update public.dishes set image_path = null where image_path = '';
alter table public.dishes add constraint dishes_image_path_valid check (
  image_path is null
  or image_path ~ '^/images/menu/[A-Za-z0-9._-]+\.(webp|jpg|jpeg|png|avif)$'
  or coalesce(app.photo_account(image_path) = account_id, false)
);
alter table public.dishes add constraint dishes_image_alt_length check (length(image_alt) <= 160);
