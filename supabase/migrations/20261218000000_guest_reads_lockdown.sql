-- Second step of 20261215000000_guest_reads.sql (owner go-ahead, 6 December 2026, backlog item 11).
-- Push only after the website that reads public.guest_menus / public.guest_menu is live: the
-- site before it reads these tables directly. From here, guests (anon) can't read menus or
-- menu_versions at all, so edits not yet published stay private; team members read their own.
-- Written to be safe to run again.

drop policy if exists menus_public_read on public.menus;
drop policy if exists menus_member_read on public.menus;
create policy menus_member_read on public.menus for select to authenticated using (app.can_edit(account_id));
drop policy if exists menu_versions_read on public.menu_versions;
create policy menu_versions_read on public.menu_versions for select to authenticated using (app.can_edit(account_id));
revoke select on public.menus, public.menu_versions from anon;
