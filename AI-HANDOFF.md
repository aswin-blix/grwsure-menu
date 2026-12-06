# Coding-agent handoff

Last updated: 4 December 2026. Read this with [AGENTS.md](AGENTS.md) before changing the project. This file is repository context, not a substitute for inspecting current source and Git status.

## Project and current state

GRWSURE Smart QR Menu is a client-facing presentation with four functional, static restaurant-menu demos. The owner is presenting the concept to clients; it is not a production ordering or review platform. (The multi-restaurant and ordering branches below change this; see their sections.)

- Repository: https://github.com/aswin-blix/grwsure-menu
- Branch: main
- Live site: https://grwsure-menu.vercel.app/ (Vercel, from main)
- Standard demo: https://grwsure-menu.vercel.app/demo/
- Event demos: /menus/christmas/, /menus/indian-special/, /menus/diwali/
- The old GitHub Pages site (https://aswin-blix.github.io/grwsure-menu/) keeps serving its last deployment for codes printed before 6 December 2026.
- Homepage QR sections: #demo and #event-menus.
- Owner's working checkout: D:\AswinBlix\Projects\others\grwsure-menu
- Last deployed change (6 December 2026): the UI redesign of the homepage, guest menus and admin, live on https://grwsure-menu.vercel.app (see "UI redesign"). Recheck Git history and deployment status rather than assuming this remains HEAD.

Photos are deliberately placeholders; the owner will supply them later.

## Multi-restaurant branch (started 4 December 2026; live on main at https://grwsure-menu.vercel.app since 5 December 2026)

Branch `multi-restaurant` turns the demo into one deployment serving many restaurants and hotels from one Supabase database. main is still the single-restaurant static demo, and "Decisions to preserve" below describes main. Hosting is decided (Vercel plus Supabase, see DEPLOY.md). It went live on 5 December 2026: main was fast-forwarded to it with the owner's go-ahead, so main is now the multi-restaurant app, not the static demo. Keep working on `multi-restaurant` and fast-forward main when the owner approves; pushing main publishes the site. The sections below that describe "main" as the static presentation predate this.

### Owner decisions

- One deployment, one database; every customer table has account_id, enforced with row-level security. Build it as a permanent design, not a stopgap.
- Admin is a website only, built phone-first. No mobile app for admins or guests.
- Admin logins: GRWSURE staff (every account) and restaurant owners and managers (only the accounts they are added to); public sign-up is off. Staff add people by email invitation (needs the email provider) or, since 6 December 2026 (live), with a temporary password from the Team tab that must be replaced at first sign-in.
- Scope comes from the approved homepage plans, not only /demo/. Release 1: menus, festival menus, guest feedback with dish ratings, Google review button for every guest, opt-in guest list with consent and opt-out, monthly top-dishes report (Premium). Real ratings only; made-up ratings stay only on the JSON presentation demo.
- Release 2, only when a paying restaurant asks: automated WhatsApp thank-you and festival broadcasts through Meta's WhatsApp Business Platform. message_log and per-plan WhatsApp allowances exist for it; nothing sends yet. The homepage marks these plan lines "Coming soon" (the `soon` list on each plan in lib/content.mjs; a unit test requires every WhatsApp or broadcast feature to be on it). Remove them from `soon` when release 2 ships.
- Three placeholder plans are seeded and editable by staff. Owners editing their own menus is unlimited; "10 changes a month" counts only changes GRWSURE staff make for them.
- The demo restaurant (kaveri-kitchen) shows the whole guest journey, including the feedback form, but never stores what visitors type.
- The three-dishes-per-category rule (decision 3 below) applies to the JSON presentation demo only. Real restaurants edit any number of dishes in the admin; the database never limited it. Confirm with the owner if this should change.
- Dish photos are optional (5 December 2026): owners upload them in the admin; a dish without one keeps the themed placeholder, as on main.
- Menu tools and offboarding (5 December 2026, owner's answers):
  - Payments are tracked by hand: a paid-until date and a billing note per customer, plus a "Payments to follow up" list on /admin/. There is no payment provider and no automatic suspension; staff decide.
  - A cancelled customer is offline: guests see "Menu not available" with the restaurant name, and the data is kept. Staff can then delete the customer permanently by typing its name.
  - Guest languages: Tamil, Malayalam and Hindi, typed by the owner. Only owner-entered text is translated (menu, category and dish names and descriptions). Buttons and labels stay in English. A guest sees the language picker only when a menu has at least one translation.
- Ordering from the table (5 December 2026, owner chose option B: "book and know its status"). Built on the `ordering` branch, then merged into `multi-restaurant` with the owner's go-ahead; its migration is on production and the preview was checked on 5 December 2026 (demo order flow, unknown order link). The owner has not yet tested a real order on a phone. Guests on an everyday menu, arriving from a table's QR code, add dishes (per size when a dish has sizes), send the order with an optional name and kitchen note, and follow its status (new → being prepared → served, or cancelled) on a private /order/<link>/ page that checks every 8 seconds. Payment stays at the counter: no payment provider. Defaults Claude chose and the owner can change: ordering is a plan switch, on for Standard and Premium, off for Basic; the table comes from the QR code's label, and the guest's name is optional; event menus do not take orders. The demo restaurant shows the whole journey but never stores an order.
- Done on 5 December 2026: Site URL and bypass secret (owner); a real order from a phone on the live site (Hotel Mano Marthadam, QR `9kuy6byb`, order 1 served; the Kaveri demo saves no orders); the paused-ordering notice, live from ff30b2e with its migration on production.
- Still open (as of 5 December 2026): Hotel Mano Marthadam's QR codes are labelled "Menu", so its orders show table "Menu" until the codes are renamed per table; final domain (needed before real QR codes are printed); real pricing (the homepage plans in lib/content.mjs are placeholders and do not mention ordering yet; the database plans list it for Standard and Premium); an email provider with custom SMTP, without which invitations and Forgot password don't work (until then staff add owners and managers with temporary passwords from the Team tab).
- Menu editor (5 December 2026): the owner found creating menus and adding dishes unfriendly; the editor was reworked the same day (see "Menu editor layout" below). Ask the owner whether it now feels right; open choices: New menu still defaults to "Event or festival", dishes reorder only with arrows.

### What exists on the branch

- supabase/migrations: 20261204000000_foundation.sql (accounts, staff, memberships, plans, outlets, menus, categories, dishes, menu_versions snapshots, sold_out, qr_links, scan_daily, audit_log, publish_menu, record_scan) and 20261204010000_feedback_guests_limits.sql (plan limits, feedback, feedback_dishes, guest_contacts, message_log, submit_feedback, outlet_features, menu_dish_ratings, monthly_dish_report, opt_out, app.publish_menu_unchecked).
- Guests read only published snapshots; drafts never show. Sold-out is live, outside the snapshot. Feedback is written only by the website server (secret key) through submit_feedback, rate-limited to 3 an hour per salted address hash per restaurant.
- supabase/seed.sql is generated from content/menus/*.json by `npm run db:seed:build`; npm test fails if it is out of date. It creates the Kaveri Kitchen demo account (Premium, is_demo) with four published menus and QR codes kkmenu, kkxmas, kkindian, kkdiwali.
- next.config.ts: static export removed; cacheComponents and partialPrefetching on. Guest data is cached with `use cache` + cacheTag (tags in lib/menu-data.ts: outlet, menu, soldout, ratings) and cacheLife hours (sold-out: minutes). The admin must invalidate those tags when it changes data. On serverless hosts runtime cache entries may not persist between requests (see node_modules/next/dist/docs/app/api-reference/directives/use-cache.md); each uncached view costs two to four small queries.
- Routes: /<outlet>/ (menus currently in date), /<outlet>/<menu>/ (menu page with feedback when the plan allows), /q/<code>/ (counts the scan, 302 to the menu with ?t=<code> as the table), /optout/<token>/. /demo/ and /menus/<slug>/ still render the JSON demo for the presentation and its existing QR codes.
- Shared guest UI: components/guest/standard-menu.tsx, event-menu.tsx, feedback-form.tsx, guest.css. lib/guest-menu.mjs (snapshot to page model, prices, phone normalising, consent wording), lib/legacy-menus.mjs (JSON to the same model), lib/feedback-action.ts (server action), lib/supabase/ (clients, generated types: `npm run db:types`).
- supabase/migrations/20261205000000_admin.sql: owners cannot change a venue's web address, currency, time zone, demo flag or removal, move venues or menus between accounts, or rename a published menu's address (staff can, except moving accounts); categories are archived (deleted_at) so rating history stays; qr_scan_totals(); user_id_by_email() for invites (server only); QR codes are readable only by the account's team and staff (guests scan through record_scan()).
- The admin, /admin/ (4 December 2026; on the preview since 5 December 2026). Phone-first website, invitation only:
  - Sign-in: Supabase Auth with SSR cookies (@supabase/ssr). proxy.ts refreshes the session for /admin and /auth and redirects signed-out visitors; it is not the security check. lib/admin/auth.ts (requireUser/requireAccount/requireStaff for pages, authoriseAccount/authoriseStaff for actions) verifies the user on every request, and the database applies row-level security as that user (lib/supabase/session.ts). The service key is used only for invites, team emails and the staff script.
  - Emails: supabase/templates/invite.html and recovery.html link to /auth/confirm/. Opening the link shows a Continue button; only that same-site POST uses the token and sets the cookie (email scanners cannot use it up, other sites cannot sign people in), then /admin/password/. Copy both templates into the production project's email settings. Locally, mail lands in Mailpit (http://127.0.0.1:54324).
  - Staff: customers list, add a customer (account, first venue, an empty "Menu" draft and its QR code, optional owner invite), account plan/status, extra venues, team: add with a temporary password (lib/admin/account-actions.ts addMemberWithPassword: the server makes a 12-character password with temporaryPassword() in lib/admin-fields.mjs, shows it once in the form message, sets app_metadata.must_change_password; an existing login only gets access and keeps its password), New temporary password per member (setTemporaryPassword: members only, never a staff login), invite by email and email a password link (both need SMTP), plans editor (/admin/plans/). A login flagged must_change_password is sent to /admin/password/ by requireUser/requireAccount and refused by the authorise* checks until it saves its own password; setPassword then clears the flag with the service key and refreshes the session. The flag is in app_metadata, which only the server can write. Staff logins are added only with `npm run admin:staff -- --email <address> --invite` (or `--password` locally).
  - Owners and staff: menus per venue, menu editor (categories, dishes, order, Today's special, offer or event details, theme, dates), live sold-out toggle, draft preview (/admin/preview/<menu>/), publish, version history with "make live", hide, delete; QR codes with scan counts, destination changes and PNG/SVG downloads; feedback with hide-from-ratings; guest list with "do not contact", delete and CSV export; Premium monthly report; venue name, tagline and Google review link.
  - Ordering (supabase/migrations/20261207000000_ordering.sql, lib/order.mjs, lib/order-action.ts, components/guest/order.tsx and order-status.tsx, app/order/[token]/, app/admin/[account]/orders/, lib/admin/order-actions.ts, components/admin/orders-live.tsx): orders and order_items are written only by place_order() (service role), which needs an active QR code of that venue, an everyday published menu, the plan switch (plans.allows_ordering), an online account and a venue not paused (outlets.ordering_paused). Prices, names and sizes come from the published snapshot, never the browser; sold-out and removed dishes are refused; limits: 1–20 of a dish, 30 lines, 60 dishes, 5 orders per guest per 10 minutes and 5 waiting orders per table. Orders are numbered from 1 each day in the venue's time zone. The team reads its orders and may change only status (new, accepted, served, cancelled); guests read one order through order_status(<status_token>). /order and /orders are reserved venue addresses. The admin Orders screen refreshes every 10 seconds (components/admin/orders-live.tsx); new-order alerts run on every admin page (see "New-order alerts" under UI redesign); each venue has a Pause orders switch. While paused, guests see a notice at the top of the menu ("Ordering from the table is paused right now. Please order with our staff.", OrderPausedNotice) instead of the Add buttons, and a link to their earlier order stays; outlet_features().ordering_paused (20261208000000_ordering_paused_notice.sql) is true only when the plan includes ordering and the account is online, so a plan without ordering never shows it. Guest browser storage: the table code and basket per tab (sessionStorage), recent order links for 12 hours (localStorage).
  - Menu editor layout (5 December 2026, after the owner found creating menus and adding dishes unfriendly): each dish row has an Edit button that opens the form below it; "Add a dish to <category>" is a full-width button whose form stays open, clears and returns the cursor to Dish name after each add (`data-refocus` in components/admin/action-form.tsx); sizes, labels and translations are folded sections; new categories can be added by tapping a suggestion (CATEGORY_IDEAS in the editor page); the publish bar is one compact row. The New menu page asks for a name, the kind (two radio cards, event still the default) and the look; dates and web address are under "More options". Do not drive a `<details>` with an `open` prop that depends on data: React closes it on the next render while someone is typing.
  - Guest caches are expired with updateTag from the actions (lib/admin/invalidate.ts). Sold-out shows at once; other edits show after Publish.
  - Server actions live in lib/admin/*-actions.ts and return messages for components/admin/action-form.tsx, which keeps typed values when something is refused. Pure helpers with unit tests: lib/admin-fields.mjs.
  - Every printed QR code encodes SITE_URL + /q/<code>/. Set SITE_URL in production.
- Dish photos (supabase/migrations/20261205010000_dish_photos.sql, lib/admin/photo-actions.ts, components/admin/photo-field.tsx):
  - Public Storage bucket `dish-photos`: 2 MB limit, WebP/JPEG/PNG only. Files live at `<account>/<dish>/<random>.<ext>`; storage policies let only that account's team and staff add, change or delete them (app.photo_account reads the account from the path). Guests load them straight from Supabase's public URL (photoBase() in lib/supabase/server.ts, photoUrl() in lib/guest-menu.mjs).
  - dishes.image_path must be empty, a demo path under /images/menu/, or a file in the dish's own account folder (CHECK constraint); image_alt is at most 160 characters.
  - The phone resizes the photo before upload (longest side 1200 px, WebP, JPEG if the browser can't make WebP), so uploads are small on mobile data. The server action checks type and size again; next.config.ts raises the server action body limit to 3 MB.
  - A new photo shows to guests only after Publish, like other edits. Replacing or removing a photo does not delete the old file, because published versions may still show it. Not built yet: a clean-up of files no version uses.
- Menu tools, billing and offboarding (supabase/migrations/20261206000000_menu_tools.sql, 5 December 2026; on production and the preview):
  - Accounts: status `cancelled` (offline), `paid_until`, `billing_note`. app.account_online() hides a cancelled account's menus and snapshots from guests (menus_public_read, menu_versions_read); outlet_features returns `online`, and the guest pages render components/guest/unavailable.tsx. deleteAccount (lib/admin/account-actions.ts) is staff only. It requires status cancelled and the exact name, refuses the demo account, and removes the account's storage files.
  - Dishes: `options` (sizes such as Half/Full, at most 6; when present, price is stored as null), `tags` (egg, jain, vegan, spicy, extra-spicy, nuts, dairy, gluten, seafood) and `translations`. Categories and menus also have `translations` (ta, ml, hi only, enforced by app.valid_translations). publish_menu_unchecked snapshots all of them.
  - Menus: `shown_from`/`shown_until` daily hours, set together. /<outlet>/ lists only menus open at the venue's local time, and windows past midnight work (withinHours in lib/guest-menu.mjs). The menu's own URL and QR code still open outside its hours.
  - Venues: `price_note` (for example "Prices include GST") and `logo_path`. The logo is uploaded like dish photos to `<account>/<outlet>/logo-<random>.<ext>`: up to 600 px, transparency kept. Replacing it deletes the old file, because the logo is read live, not from a snapshot.
  - Admin: bulk "Add many dishes at once" (one dish per line, `Name | price | description | veg/non-veg/egg`, sizes as `Half 180 / Full 320`, "Heading:" lines create categories, pasted spreadsheet rows work, at most 300). It is all or nothing, reports line numbers and refuses names already on the menu. Also: move a dish to another category, food labels, translation fields, "Copy this menu" (public.copy_menu, to any venue of the same account, as a new unpublished draft) and a logo and price note in Settings. Parsers live in lib/admin-fields.mjs.
  - Guest UI: language picker (components/guest/language.tsx, choice saved in localStorage), translated text shown with the English dish name underneath, size prices, food labels, logo and price note. The veg filter leaves out egg dishes.
- Security review (4 December 2026, independent read of the code): no high or medium issues. Known low items left by design or for later: the menus row of a published menu (title, intro, settings, dates) is public, so unpublished edits to those fields are readable through the API before publishing (fix: guest pages read only snapshots, and narrow menus_public_read); sold_out is publicly listable (ids only); feedback and guest-list rows stay readable to owners after a plan downgrade through the API (the admin hides them); owners and managers have the same powers.
- Not built yet: automatic suspension for overdue payments (by choice), translated buttons and labels, clean-up of unused photo files, homepage plans read from the database, counting the "10 team changes a month", WhatsApp (release 2), CI for the branch; for ordering: online payment, a kitchen printer or separate kitchen screen, and translated order buttons.

### Before merging

- Live check of https://grwsure-menu.vercel.app/ (5 December 2026): production builds main (the static presentation); /admin/, restaurant pages, /q/ and /optout/ return 404 there. All presentation pages, links, filters and contact links worked. Its QR images point to aswin-blix.github.io, which redirects to aswinblix.dev; regenerate them for the final domain. Fixed on this branch since: sideways scroll at 1024–1280 px (hero orbit, now clipped by .hero-band), missing favicon (app/favicon.ico, icon.png, apple-icon.png made from the logo mark), WhatsApp plan lines marked "Coming soon".

- Deployment steps and owner decisions (5 December 2026: Vercel preview of this branch first, grwsure-menu.vercel.app as SITE_URL until a domain is chosen, Supabase built-in email for now, demo restaurant included): see [DEPLOY.md](DEPLOY.md). Its "Progress" table is the place to resume: steps 1–6 are done, step 7 (checking the preview, including a real order) is in progress, step 8 (go live) waits for the owner. The production Supabase project (ref abofqlpmtecahbotqtmd, Mumbai) has all 6 migrations and the seed. Supabase lets you edit email templates only with custom SMTP, so invites and password resets wait for an email provider; until then logins are created with `--password`. Claude Code's auto mode blocks Claude from running `npx supabase db push --remote` even with the owner's go-ahead, so the owner runs it; Claude does the dry run and read-only checks.
- Keep github.io QR destinations working (homepage QR images and any printed codes) or redirect them before switching hosts.

### Local setup on this branch

Docker must be running. From the repository root:

```sh
npm ci
npx supabase start        # first run downloads images; applies migrations and seed
cp .env.example .env.local  # fill from `npx supabase status`; FEEDBACK_HASH_SECRET = openssl rand -hex 32
npm run dev
```

`npx supabase db reset` reapplies migrations and the seed. `npx supabase stop` shuts the stack down (data is kept); restart it after changing supabase/config.jsonc or the email templates. Open http://localhost:3000/kaveri-kitchen/ or http://localhost:3000/q/kkmenu/.

For the admin, create a local staff login, then sign in at http://localhost:3000/admin/:

```sh
npm run admin:staff -- --email you@example.test --password 'ChooseOne2026'
```

## UI redesign (started 6 December 2026 on branch `ui-revamp`; live on main since 6 December 2026)

The owner asked for a full redesign of the homepage, guest menus and admin: more interactive and professional, using Framer Motion, three.js and GSAP where they help, responsive and friendly on phones, with no loss of speed. The owner approved a sample page first (design-preview/index.html, untracked).

- Direction: navy `#14213d` and saffron `#f28c1b` from the GRWSURE logo on white (tokens in app/globals.css), replacing the cream and serif look. One type family, Anek: public/fonts/anek-text.woff2 (weights 400 to 700) and anek-display.woff2 (the wide heading cut, 650 to 800) were cut from the OFL Anek Latin variable font with fonttools (`varLib.instancer`, then `pyftsubset` to Latin-1, common punctuation and the rupee sign), about 53 KB together; Anek Tamil, Malayalam and Devanagari come through next/font/google without preload, so a browser fetches a script only when a page shows it.
- 3D only where it earns its download: the homepage hero QR code, and (planned) the guest's order status screen. Never on the menu list. The admin gets no 3D.
- Phase 1, the homepage, is done (6 December 2026): app/page.tsx (server; builds the demo QR code from SITE_URL), components/home/home.tsx, journey.tsx, qr-stage.tsx, qr-scene.ts, app/home.css.
  - The hero ships a plain SVG QR code. After the page has loaded and is idle, capable devices swap in the three.js scene (its own chunk, about 131 KB): skipped with reduced motion, data saver, under 4 GB of memory or under 4 cores, or without WebGL. It draws frames only while assembling, following a pointer or scrolling. Tiles are full width and evenly lit so the code scans; a browser test decodes it flat and tilted.
  - The guest journey: on phones each step carries its own HTML phone screen; from 901px one phone is sticky and GSAP ScrollTrigger (imported when the section is near, never with reduced motion) ties the screens to the scroll position. An IntersectionObserver does the same job without GSAP.
  - The homepage no longer imports the motion package; its transitions are CSS. Motion stays installed for the guest menus.
  - Copy now says the product takes orders (hero, journey step 2, the orders-or-payments question). Prices are still placeholders.
  - Measured on a throttled phone profile (390px, 1.6 Mbps, 150 ms, 4x CPU slowdown, local `next start`): before 557 KB and largest paint at 2.9 s; after 402 KB and 0.7 s, the 3D chunk included.
- Phase 2, guest pages, is built and tested locally (7 December 2026) and measured (6 December 2026, see below); the owner reviewed it and asked to go ahead with the admin. components/guest/guest.css was rewritten from scratch (phone first, scoped under `.guest`, no legacy import); app/demo/menu.css and app/menus/events.css were deleted.
  - Menu (standard-menu.tsx): sticky top bar and sticky category bar (shared components/tabs.tsx), specials swipe sideways on phones, dish rows with the photo on the right and Add on its lower edge; dishes with sizes get one row per size and hide the summary price line. The veg mark sits beside the dish heading, not inside it, so the heading's name stays the dish name.
  - Ordering: the basket bar and the order sheet (order-sheet.tsx, Motion loaded only with the sheet, prefetched on the first Add). The sheet is a native modal `<dialog>`: closes with Escape, the close button, a tap outside or a drag down by its handle. It must be closed before moving to the status page, or it stays open invisibly and blocks taps there (fixed; tests/admin-flow.mjs checks no dialog is left open).
  - Order status (order-status.tsx): a drawn serving dish, swapped on capable devices for a small three.js one (order-token.ts) that turns on each status change and lifts its lid when served, drawing nothing in between.
  - Festival menus share one layout with five colours per theme. "Back to the QR presentation" now goes to `/#demo`.
  - Measured 6 December 2026 on the same throttled phone profile, cold cache, median of three, both builds served by local `next start` (before = commit 13ccb21): /demo/ 345 KB and largest paint 1.18 s before, 213 KB and 0.58 s after; the festival menus 342–343 KB and 1.18 s before, 210 KB and 0.57 s after. Most of the saving is fonts (180 KB of DM Sans/Serif before, 52 KB of Anek after); scripts are unchanged at about 145 KB.
  - The order bar's "3 items" spacing is correct once settled at 320 and 390px, also with two-digit counts; the earlier screenshot caught the 0.25 s count pop (scale 1.5). With the local database the full ordering flow passed (npm run test:admin, 6 December 2026) and the bar, sheet, status page and paused notice were checked on a 390px screen; a check on a real phone is still worthwhile.
  - Fixed 6 December 2026: page text showed through the sticky bars (homepage header, guest top bar and category bars) in Chrome and Android. Writing both `backdrop-filter` and `-webkit-backdrop-filter` made the production CSS minifier keep only the prefixed one, which Chrome ignores. Write only `backdrop-filter`; the build adds the prefix. tests/browser/site.spec.ts checks the blur, but only against `next start`, since the dev server does not minify.
- Phase 3, the admin, is built and tested locally (6 December 2026) after the owner approved a clickable preview (design-preview/admin.html, untracked). The owner asked that every page work on all devices.
  - app/admin/admin.css was rewritten from scratch (phone first, same class names, so most pages only changed look). app/legacy.css, the DM Sans and DM Serif fonts and their licences were deleted; every page now uses Anek.
  - Frame: account pages (app/admin/[account]/layout.tsx) get a navy side bar from 1024px, and below that a top bar with Sign out plus a fixed bottom bar (components/admin/account-tabs.tsx) with the first three sections and More for the rest; More closes on a tap outside or after moving to a section. CSS shows one navigation or the other, so each link is visible once. Orders shows the count of new orders from the last 18 hours. Staff pages outside one restaurant (customers, plans, new customer) and sign-in keep a simple top bar or centred card.
  - Orders (components/admin/order-board.tsx): New, Preparing and Done as three columns when the board is 720px wide or more (a container query, so tablets get columns too); narrower, one column at a time picked with three buttons, kept across the 10-second refresh. Orders waiting more than 10 minutes show their time in red; Served is green.
  - Menu editor: dish rows with photo or placeholder, an on/off sold-out switch and Edit; the less-used tools are one "Menu tools" list; Publish sits in a right-hand column when the main area is 900px or wider, otherwise a bar above the bottom tabs.
  - Checked at 360, 768 and 1280px on every admin page (no sideways scrolling, tap targets 40px or more apart from text links inside sentences), and the auto-refresh never brings back the loading line. npm run test:admin now taps Preparing and Done on the phone board and checks the side bar, bottom tabs, three columns and Publish column at 768, 1280 and 1920px.
  - Measured 6 December 2026 (throttled phone profile, local `next start`, before = commit bd3ea46): admin sign-in 305 KB and largest paint 0.67 s before, 212 KB and 0.57 s after; /admin/forgot/ 302 KB to 208 KB. The guest menu is unchanged at 213 KB.
- Each phase: phone first, tap targets of 40px or more.
- Went live on 6 December 2026 with the owner's "go live": main fast-forwarded from 13ccb21 to 1a8b614 (`ui-revamp` pushed too), then a follow-up fix for the sign-in page's label spacing. No migrations or environment changes were needed. The GitHub checks (`Checks`, ci.yml) passed and Vercel reported the production deployment complete. Checked live without signing in: the homepage, /demo/, the three festival menus, /kaveri-kitchen/ and its menu, and /admin/login/ load (200) and /admin/ redirects to sign-in; /q/kkmenu/, /q/kkxmas/, /q/kkindian/ and /q/kkdiwali/ redirect to their menus; the live festival and demo QR images decode to grwsure-menu.vercel.app addresses; on a 390px phone profile the pages have no sideways scrolling, no failed requests or page errors, and the sticky bars blur. The signed-in admin and a real order were not checked live (no production login was used); they passed locally against the local database.
- New-order notifications (live on main since 6 December 2026, commit ed6b949; see DEPLOY.md for what was checked live). History: on 6 December 2026 the owner asked to be notified of new orders; an in-page version (banner and chime while the admin is open, commit 3912638) went live first; the owner then found it missing on /admin/ and asked for a permanent solution, also for hotel managers limited to their own restaurants. The result has two layers:
  - Web Push, for the device whether or not the admin is open (screen locked, browser closed): supabase/migrations/20261209000000_push_subscriptions.sql stores one row per browser that turned notifications on (endpoint, keys, owner login, device name; service role only, no direct access for signed-in users; endpoints limited to https, or 127.0.0.1 for tests). lib/order-action.ts calls notifyNewOrder (lib/push.ts) with `after()` once the guest has their answer, so ordering isn't slowed. It sends to every device of the account's members (owners and managers) and of GRWSURE staff, never to members of other accounts; each push is encrypted with web-push's generateRequestDetails and sent with fetch (TTL 30 minutes, urgency high); subscriptions the push service reports ended (404/410) are deleted. Message text: lib/push-message.mjs ("New order #12 · Table 7", body "Restaurant: 2× Biryani (Full), 1× Tea", one tag per order; since the guest-changes work also "Order changed" and "Order cancelled by guest", with the order reference at the end of the body). Devices: lib/admin/push-actions.ts (save, remove, send a test; endpoints only from known push services, so the server can't be pointed elsewhere) and components/admin/push-device.tsx. Turning on happens from the prompt card at the top of admin pages or Settings → New-order notifications (Turn on, Send a test, Turn off for this device). A browser that already allowed notifications re-saves its subscription for whoever signs in; signing out deletes that browser's row for the person signing out (cookie grwsure_push holds the endpoint); "Turn off" is remembered so it isn't turned back on by itself. public/admin-sw.js (scope /admin/) shows the notification, tells open admin pages to check at once, and opens that restaurant's Orders when tapped. iPhone and iPad: Apple allows web notifications only from a Home Screen web app, so public/admin.webmanifest (start /admin/, standalone, icons in public/admin-icons/ scaled from app/apple-icon.png; a sharper 512px icon would be better) and the "Add to Home Screen" instructions in the prompt and Settings. Needs VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (see .env.example); without them push is off and the switch is hidden.
  - On screen, every signed-in admin page (account pages, AdminShell pages, the preview): components/admin/order-alerts.tsx checks app/admin/new-orders/route.ts (waiting orders of every restaurant the user can manage, by row-level security) every 10 seconds while visible, 20 while hidden, and at once when a push arrives or the tab comes back; one loop only, each check limited to 8 seconds. A new order plays a chime (after the first tap, a browser rule), shows a banner naming the restaurant when it isn't the one on screen, and keeps the Orders count and tab title current. Seen orders are kept per tab in sessionStorage.
  - Tests: tests/push.test.mjs (message text, accepted endpoints and keys, device names), tests/db/push.test.sql (no direct access, endpoint and key checks, rows removed with the login), and npm run test:admin, which gives the server throwaway keys and runs a stand-in push service: it decrypts what staff, the owner and a manager receive, checks a manager of another restaurant receives nothing (push or on screen), that an ended subscription is deleted and that signing out removes that browser; plus the banners on a restaurant page and the customer list. Measured 6 December 2026 (throttled phone profile, local `next start`): guest menu unchanged at 213 KB and 0.59 s.
  - Limits: each person turns notifications on per device; Android and computers work in the browser; iPhone needs the Home Screen app (iOS 16.4 or newer); phones in battery-saving modes may delay pushes.
- Still open (6 December 2026): new-order notifications on an iPhone from the Home Screen; unknown addresses returning 200 instead of 404 (below); a sharper 512px Home Screen icon. The temporary-password Team feature went live on 6 December 2026 (561fead) and has not been used live yet. The owner's live push test on 6 December 2026 used a real Android phone and a real order on the live site with the new admin, which covers the earlier "real phone" and "real order" items.
- Guest order changes and order references (built 6 December 2026 on `ui-revamp`; live since 6 December 2026: the owner pushed migration 20261210000000 to production, `migration list --remote` confirmed it, then main was fast-forwarded to c712a6e with the owner's go-ahead; GitHub checks and the Vercel deployment passed; live menus, admin sign-in and QR redirects respond and the served menu code includes change mode. Not yet tried live with a real order: change and cancel from a guest phone at a real restaurant). The owner reported that guests couldn't cancel or change a placed order and that orders had no reference, and chose: **a guest may change or cancel until the restaurant accepts the order; after that, "please ask the staff"**.
  - Database: supabase/migrations/20261210000000_guest_order_changes.sql. orders.reference (GR- and six characters without look-alikes, unique, never reused, backfilled for old orders; the daily #number still restarts each day); cancelled_by (guest or restaurant, kept in step with status by a trigger, so staff still change only status); guest_changed_at and guest_changes (at most 10 changes). Pricing moved into app.price_order_lines, shared by place_order and guest_change_order, so a change is checked exactly like a new order (published prices, sold out, sizes, limits). guest_cancel_order and guest_change_order (service role only, by the order's private link) lock the order row, so a guest change and a staff Accept at the same moment are serialised: whichever comes second sees the other. order_status adds reference, guest_name, cancelled_by, guest_changed_at, can_cancel, can_change and items[].dish_id. Tests: tests/db/guest-changes.test.sql.
  - Server: lib/order-action.ts cancelMyOrder and changeMyOrder (same input checks as placeOrder), which notify the restaurant's devices with `after()`: lib/push.ts notifyOrder(id, "new" | "changed" | "cancelled"); lib/push-message.mjs titles "New order #12", "Order changed #12", "Order cancelled by guest #12", body ending " · GR-XXXXXX", the same tag per order so a later notice replaces the earlier one.
  - Guest: the status page shows "Ref GR-…", and while the order is new: Change order and Cancel order (cancel asks once more on the page), "You changed this order at …", and "You cancelled this order" (no "pay at the counter" on cancelled orders). Change order turns the order back into a basket (lib/order.mjs basketFromOrder) stored with its link under sessionStorage `grwsure-editing:<venue>` and opens its menu in change mode: works without a table code, a bar "Changing order N … Stop changing", the sheet titled "Change order N" with name and note filled in and Update order. Dishes deleted or sold out since are left out with a notice. When the menu opens in change mode it asks the server whether the order can still be changed and leaves change mode with a notice if not; Update is refused by the server anyway once accepted, and the refusal stays visible on the status page.
  - Next.js keeps up to 3 recent pages alive, hidden in React Activity (Cache Components). So the status page checks the order again as soon as it is shown again and follows fresh server data, and the cancel question closes when the page is hidden. Keep this in mind for any page whose state must be current when returned to.
  - Admin: order cards show "Ref GR-…", "Changed by guest at …" and "Cancelled by guest"; Restore on a guest-cancelled order asks first. /admin/new-orders/ includes `changed`, and the on-screen alert announces "Order changed #N" once per change (seen keys id and id@changed).
  - Tests (6 December 2026, local): npm test 61 passing (basketFromOrder, cleanEditing, push wording for each event); npm run test:db all 7 files passing; npm run build; npm run test:admin passing, now also: reference shown and in the push, change from the table's phone (basket, name and note carried over, total and note saved, push "Order changed", admin alert and card), change mode on another phone without a table code, Stop changing, a change left open ending by itself once accepted, Cancel refused by the server after Accept with the message kept, and a guest cancel (Keep my order, then cancel, push to the owner, admin card, Restore asks).
  - Order of release mattered and still matters for rollbacks: the code needs the migration (place_order returns the reference, order_status the new fields).
- Next request to plan (owner, 6 December 2026): an admin feature to see which table a booking or order came from; clarify first whether this means a per-table view of orders, reservations, or fixing table labels.
- Test note: on 6 December 2026 npm run test:admin once timed out clicking a menu link early in the run (step "Menu" in the editor, before any of that day's changes are exercised); it passed in the eight runs before and after. Watch for it; if it recurs, look at what holds the click (an overlay or a navigation in progress).
- Noticed during the live check (not caused by the redesign, which changed no routes): unknown addresses such as /no-such-place/ or /kaveri-kitchen/no-such-menu/ show "This page could not be found" but return HTTP 200 instead of 404, probably because the not-found result comes after streaming has started (Cache Components). Harmless for guests, and search indexing is off; worth fixing so links report 404.
- Since 6 December 2026 the homepage's festival QR images and public/images/demo-qr.* encode https://grwsure-menu.vercel.app addresses (lib/event-menus.mjs, lib/demo-menu.mjs, regenerated with npm run generate:qr); the github.io addresses keep working for codes printed earlier.
- Tests: tests/browser/site.spec.ts was rewritten for the new homepage (run it against `next start -p 3100` when a `next dev` is already running in this folder, since Next refuses a second dev server); tests/server-pages.mjs has a new homepage block. site.spec.ts also checks the demo and festival menus at 320, 390 and 1280px for overflow, tap sizes and the sticky category bar.

## Decisions to preserve

1. Hosting: Vercel with Supabase, chosen by the owner on 5 December 2026 (see DEPLOY.md); Vercel deploys main. The earlier GitHub Pages site only keeps its last deployment, for codes printed before the move.
2. Each menu has a separate permanent URL and QR code. Editing dishes does not require a new QR. Never silently change slugs or the public domain.
3. Exactly three dishes per category, including the standard presentation preview. Current totals: standard 9, Christmas 18, Indian Special 12, Diwali 12. Highlighted specials reuse dishes, not a fourth category item. Vegetarian filtering can show fewer.
4. No search boxes. Keep category/section navigation and vegetarian filtering.
5. No review form on guest menu pages; no database, customer-data collection, ordering, payments or booking. These rules describe the JSON presentation on main; the multi-restaurant branch adds a database, feedback and the guest list, and the ordering branch adds ordering from the table (no payments or booking). The original presentation still has a simulated rating/thank-you preview explaining the proposed product; it does not submit anything.
6. The owner chose simple GitHub-editable files, not an admin CMS. Menu content is JSON; no browser upload interface.
7. All dish photos remain blank for now. Use the existing themed placeholders. Real local photos can be added later.
8. Christmas: red/evergreen/gold, curated from the supplied buffet reference; BD 6 adult / BD 3 kids as illustrative prices, no stale 2023 event date. Indian Special: cream/olive/terracotta, illustrative INR prices (not conversions of the reference). Diwali: plum/gold/diya motifs, vegetarian sample menu.
9. Presentation pricing is placeholder only (owner confirmed 4 December 2026): setup ₹4,999 up to 10 tables; monthly ₹499 / ₹999 / ₹1,499, excluding GST; annual fee is ten monthly payments for twelve months; extra table stands quoted separately. These are not confirmed GRWSURE prices. The pricing section shows an "Illustrative pricing" label from pricingNote in lib/content.mjs; keep it until real prices are supplied, and do not base costing or positioning on these figures.
10. Keep demo labels. Restaurant identity, dishes, ratings and offers are illustrative.

## Architecture and source map

Stack versions are pinned in package.json/package-lock.json: Next.js 16.5.0 App Router (upgraded from 16.4.1 on 4 December 2026 to clear npm audit advisories; npm audit then reported 0 vulnerabilities), React 19.3.1, Motion 14.2.0, TypeScript 7.0.2. Use Node 24 to match CI. Next.js local documentation is under node_modules/next/dist/docs; read relevant guidance before framework changes.

| Concern | Source |
| --- | --- |
| Presentation, story, contact, pricing UI | app/page.tsx |
| Design tokens and base styles | app/globals.css; homepage styles in app/home.css; guest styles in components/guest/guest.css; admin styles in app/admin/admin.css |
| Standard menu page and styles | app/demo/ |
| Statically generated event routes | app/menus/[slug]/page.tsx |
| Guest menus (standard, event, ordering, order status) and their styles | components/guest/*.tsx, components/guest/guest.css (event themes: `.event-menu[data-theme=…]`) |
| Homepage sections, 3D QR hero, guest journey | components/home/ (home.tsx, qr-stage.tsx, qr-scene.ts, journey.tsx), app/home.css |
| Admin pages, navigation, orders board | app/admin/, components/admin/ (shell.tsx, account-tabs.tsx, order-board.tsx), app/admin/admin.css |
| Menu content and editing instructions | content/menus/*.json, content/menus/README.md |
| Event registration and canonical QR URLs | lib/event-menus.mjs |
| Standard dishes, specials, computed offer | lib/demo-menu.mjs |
| Plans, presentation menu filtering, enquiry helpers | lib/content.mjs |
| Type declarations for JS data exports | lib/*.d.mts |
| Asset base-path helper | lib/assets.ts |
| Optional photo + load-error fallback | components/dish-image.tsx |
| Festival QR cards / decorative motifs | components/home/home.tsx (#event-menus), components/event-motif.tsx |
| QR generation | scripts/generate-qr.mjs |
| Generated, tracked QR SVG/PNG files | public/images/*-qr.* |
| Future real dish photos | public/images/menu/ |
| Original PDF crops / local fonts | public/images/, public/fonts/ |
| Next.js settings (server mode, Cache Components) | next.config.ts |
| Publication | Vercel (production from main, previews for other branches); .github/workflows/ci.yml runs checks only. pages.yml was removed. |

JSON imports use import attributes: with {type:"json"}. Keep the corresponding declaration files aligned with changes to exported data shapes.

The JSON event routes (app/menus/[slug]/) use generateStaticParams and dynamicParams=false. The site runs in Next.js server mode on Vercel with Supabase (see DEPLOY.md). Motion animates the guest order sheet; GSAP drives the homepage journey on wide screens; three.js draws the homepage QR hero and the order-status dish, each loaded only on capable devices.

## Editing content and images

Start with [the owner-facing editing guide](content/menus/README.md).

- standard.json: dishes, specialIds and offer (including itemIds used to calculate the regular total).
- christmas.json, indian-special.json, diwali.json: headings, pricing, highlight and sections/items.
- Replace a dish when its category already has three. Keep IDs unique and references valid.
- Update duplicated headline/highlight price text when changing a related dish price.
- image is empty for a placeholder, or a local path such as /images/menu/paneer-tikka.webp. Upload the file under public/images/menu first.
- Do not put public or /grwsure-menu in the image field. assetPath adds the deployment prefix.
- imageAlt is optional descriptive text; the component falls back to the dish name. A failed image request falls back to the placeholder.
- Tests require an image field and imageAlt field on each current data entry, even when blank; validate local paths and uploaded file existence.
- To add an event, add its JSON, import/register it in lib/event-menus.mjs, reuse/add theme styles and motif, generate QR assets and update relevant event-count/theme tests.

## Local work and validation

Inspect git status --short and diffs first. Preserve unrelated work. npm ci is for a new checkout or dependency changes; do not reinstall unnecessarily.

PowerShell, from the repository root:

```powershell
npm ci
npm run dev
```

Development: http://localhost:3000. Leave NEXT_PUBLIC_BASE_PATH unset for normal local development.

For changes affecting production menus:

```powershell
npm test
npm run typecheck
$env:NEXT_PUBLIC_BASE_PATH = "/grwsure-menu"
npm run build
node tests/pages-export.mjs
Remove-Item Env:NEXT_PUBLIC_BASE_PATH
git diff --check
```

Stop and fix a failing step before proceeding. The shell does not automatically stop subsequent commands after every failure.

For POSIX shells, use NEXT_PUBLIC_BASE_PATH=/grwsure-menu npm run build, then node tests/pages-export.mjs. The export test defaults to that prefix.

- npm test: content/pricing/filtering contracts, exact category counts, photo fields/paths, dish references, offer arithmetic and independent QR PNG decoding; on the multi-restaurant branch also the guest-menu model, phone and price formatting, and that supabase/seed.sql matches the JSON. Baseline: 16 passing on main, 47 on the multi-restaurant branch, 52 on the ordering branch (5 December 2026; ordering adds tests/ordering.test.mjs).
- npm run typecheck: strict TypeScript.
- npm run build: produces out/. A build alone does not prove browser functionality or live deployment.
- node tests/pages-export.mjs (main only; replaced by tests/server-pages.mjs on the multi-restaurant branch): starts and stops its own static server, verifies repository-prefixed resources, QR screenshot decoding, all four menu pages, filters, absence of search/review forms, placeholders and mobile overflow; writes desktop/mobile screenshots to test-results/.
- npm run test:e2e: separate original presentation suite in tests/browser/site.spec.ts (layout at 1440, 1280, 1024, 390 and 320 px; favicon and icons; "Coming soon" plan badges). playwright.config.ts starts/reuses a development server on port 3100. Run when presentation interactions change; unset NEXT_PUBLIC_BASE_PATH first. Next.js allows only one `next dev` per folder, so if one is already running on port 3000 the suite cannot start its own. Point a temporary config at http://localhost:3000, not 127.0.0.1: the dev server blocks hot-reload from 127.0.0.1, so the page never becomes interactive and click tests fail. All 9 passed this way on 5 December 2026.
- npm run test:db: applies supabase/migrations to a throwaway local Postgres (initdb, pg_ctl, psql on PATH; no Docker needed), giving each tests/db/*.test.sql file its own fresh database with tests/db/supabase-stub.sql standing in for Supabase roles and auth.uid(). Run when anything in supabase/ changes. Four files on 5 December 2026 (isolation, feedback, admin, which covers photo storage rules, and menu-tools: offline accounts, sizes, labels, translations, hours, copy_menu, logo paths), all passing; a fifth, ordering (plan and pause switches, table codes, published prices and sizes, sold-out, limits, status link, team isolation), added on the ordering branch, passes too; isolation and feedback also passed against the local Supabase stack (run each after `npx supabase db reset --no-seed`).
- node tests/server-pages.mjs (multi-restaurant branch, replaces tests/pages-export.mjs): after `npm run build`, starts `next start` on port 3310 (or uses BASE_URL), loads tests/fixtures/guest-test-data.sql into local Supabase (SUPABASE_DB_URL or `supabase status`) and removes it afterwards. Covers the presentation, JSON demo menus and their QR images, the database demo restaurant, a Standard and a Basic restaurant, QR redirects, scan counts, sold-out, ratings, feedback, consent, opt-out, not-found pages and 320px layout. Passed locally on 4 December 2026.
- npm run test:admin (tests/admin-flow.mjs, multi-restaurant branch): after `npm run build`, with local Supabase running, starts `next start` on port 3311, creates throwaway logins and an "Admin Test" customer, and drives the admin on a phone-sized screen: sign-in errors, adding a customer, taken addresses, categories, dishes, price validation, preview, publish, sold-out, edit-then-publish, rollback, QR redirect, scan count and PNG decoding, guest feedback, staff invite email to password, a manager added with a temporary password (shown once, forced change at first sign-in, the temporary password refused as the new one, New temporary password replaces the old one, staff logins can't be reset), owner isolation (another account, its guest list, QR files and draft preview, plans, team), feedback hiding, guest CSV, venue settings, password reset, and dish photos (a 2400 px PNG resized to a 1200 px WebP before upload, description-only save, unreadable file refused, photo shown in preview and to guests after publishing, removal keeping the published file). Since the editor rework on 5 December 2026 it also checks category suggestions, that the add-dish form stays open and focused, and the New menu page (kind, dates the wrong way round). On the ordering branch it also places a real order from a table code (sold-out caught mid-order, basket kept after reload), accepts and serves it from the Orders tab while the guest's status page updates (and, since 6 December 2026, the guest changing and cancelling before acceptance and being refused after it), pauses ordering, and checks another customer's orders are not found. It then covers the menu tools: bulk add with line errors and duplicates, labels and Tamil translations, moving a dish, size errors, price note and logo, the guest view in Tamil, the veg/egg filter, hours, copying a menu, and billing (overdue list, cancel to offline, back online, permanent delete). Removes what it created, including uploaded photo files. Passed locally on 5 December 2026, with the menu tools included.
- node --test tests/dev-origin.test.mjs: optional HMR-specific checks; requires a separately running dev server on port 3000. Use for LAN/HMR configuration changes.

Browser tests default to installed Microsoft Edge. On another machine, install a Playwright-supported browser and set PLAYWRIGHT_CHANNEL, e.g. chromium. Do not claim browser QA passed when the browser is unavailable.

No lint script is currently defined. Do not invent a successful lint result.

## Publishing and live verification

Pushing to main publishes the public site: Vercel builds production from main (and a preview for every other pushed branch), and GitHub Actions runs .github/workflows/ci.yml, which only checks (npm ci, unit tests, typecheck, database tests, build). Treat a push as deployment. Follow the current user's authorization; prior successful deployments are history, not unlimited authorization for unrelated changes. A migration in supabase/migrations/ must reach production before or with the code that needs it (DEPLOY.md).

```bash
gh run list --repo aswin-blix/grwsure-menu --branch main --limit 3
gh run watch RUN_ID --repo aswin-blix/grwsure-menu --exit-status
gh api repos/aswin-blix/grwsure-menu/commits/SHA/status --jq '.statuses[] | "\(.context) \(.state) \(.description)"'   # Vercel's deployment status
```

A successful check run and Vercel status verify the build; then check the live pages on https://grwsure-menu.vercel.app for the changed behavior. Local tests do not prove a deployed page is current. The CI run does not run browser tests; run those locally (npm run test:e2e against `next start`, node tests/server-pages.mjs, npm run test:admin with local Supabase).

QR generation: npm run generate:qr. Canonical standard URL is in lib/demo-menu.mjs; event URLs are in lib/event-menus.mjs. If hosting changes, update both, regenerate all QR assets and preserve redirects where printed codes exist. A Vercel deployment alone does not redirect existing GitHub Pages QR links.

Never commit node_modules/, .next/, out/, test-results/, playwright-report/, environment files or credentials.

## Environment and troubleshooting

- This checkout was moved to D: because Windows Defender Controlled Folder Access blocked writes in the Documents workspace. Work in the user's selected D: checkout. Do not disable security controls or move the project back as a workaround.
- Some agent sandboxes need explicit filesystem/network access for D: or GitHub CLI. Request the appropriate tool permission; do not repeatedly ask the user to reconfirm the feature itself.
- allowedDevOrigins currently includes 192.168.31.64 for the owner's LAN. It is machine-specific. If HMR fails, inspect server logs and update only the exact host when needed, then restart the dev server. Avoid wildcards. HMR is not part of the published static site.
- Next builds may change next-env.d.ts between .next/dev/types and .next/types. Inspect its diff; discard only generated changes you introduced, never unrelated edits.
- Do not kill the owner's running server. Use the export test's self-managed server for production checks.
- One temporary local photo fixture previously verified both successful image loading and request-failure fallback. It was removed; no fixture or real photo is meant to be deployed. test-results/ scripts are disposable, ignored artifacts, not a portable testing API.
- Source reference PDF and WhatsApp images lived in the owner's Downloads folder and may be absent on another machine. The app builds from committed assets/data without them. See ASSETS.md for provenance.
- Prior Actions runs reported action-runtime deprecation notices; they did not block successful deployment. Investigate current logs before changing workflow versions.

## Documentation map and maintenance

- [README.md](README.md): quick start.
- [content/menus/README.md](content/menus/README.md): owner content/photo edits.
- [DEPLOY.md](DEPLOY.md): production Supabase and Vercel setup, step by step.
- [QR-DEMO.md](QR-DEMO.md): menu URLs and QR lifecycle.
- [GITHUB-PAGES.md](GITHUB-PAGES.md): retired GitHub Pages setup, kept for history (the github.io site still serves its last deployment).
- [ASSETS.md](ASSETS.md): asset provenance.
- [VERIFICATION.md](VERIFICATION.md): historical checks. Older sections describe earlier builds, including removed search; they are not the current feature specification.
- [AGENTS.md](AGENTS.md): contributor rules, with a Next-generated block to preserve.

After a material change, update relevant docs and this handoff's current decisions/status. Do not update old verification claims as if they had been rerun. Record what was actually checked and distinguish local from live results.

## Paste into another coding agent

> Work in the aswin-blix/grwsure-menu repository. Read AGENTS.md, AI-HANDOFF.md, DEPLOY.md (its Progress table) and content/menus/README.md, then inspect Git status and relevant source before editing. Most current work is on branch multi-restaurant (Vercel preview, production Supabase); main is the static presentation. On main, preserve the static deployment, existing QR URLs, exactly three dishes per category, JSON editing, photo placeholders and absence of search/review forms on guest menus. Complete this task: [describe the requested change]. Run the relevant validations, update documentation, review the diff, and report local versus live verification separately. Only commit/push when authorized for this task.
