# Deploying the multi-restaurant website

How the site goes live on Vercel with a production Supabase database. Decided on 5 December 2026: test on a Vercel preview of the `multi-restaurant` branch first, then merge to main. Use the Vercel address (grwsure-menu.vercel.app) until a real domain is chosen, use Supabase's built-in email for now (the sending domain will be decided later), and include the Kaveri Kitchen demo restaurant.

## Progress (updated 6 December 2026: live, with the UI redesign and push notifications)

| Step | State |
|---|---|
| 1. Supabase project | Done. Project `grwsure-menu`, ref `abofqlpmtecahbotqtmd`, Mumbai, Free plan, organization GRWSURE. |
| 2. Database | Done. All 8 migrations as of 6 December 2026 (menu tools and ordering added on 5 December, the paused-ordering notice and push_subscriptions on 6 December) and the seed applied; the first 6 and the seed were checked with a read-only query: Kaveri Kitchen demo with 4 published menus, QR codes kkmenu/kkxmas/kkindian/kkdiwali, 3 plans, dish-photos bucket, no users. |
| 3. Sign-in settings | Done. Site URL changed to `https://grwsure-menu.vercel.app` after go-live (checked on 5 December 2026: a bad verify link redirects there). Earlier, for testing: Sign-up off (confirmed through the Auth API). Site URL set to the branch preview address and both Redirect URLs present (dashboard screenshot, 5 December 2026). Email templates blocked: Supabase lets you edit them only with custom SMTP (see step 3). |
| Build settings | Checked: framework Next.js, no overrides, root directory empty. |
| 4. Vercel environment variables | Done. Confirmed from dashboard screenshots: the 5 variables on Production and on Preview, with `SITE_URL` set separately for each. `.env.supabase-production` holds the Supabase values (and the old bypass secret, which no longer works). |
| 5. Preview | Working. Rebuilt from commit 9305b18 (a Redeploy from the dashboard had not happened). Checked with the bypass secret: presentation, `/kaveri-kitchen/` and all four menus load; `/q/kkmenu/`, `/q/kkxmas/`, `/q/kkindian/` and `/q/kkdiwali/` redirect to their menus; an unknown QR code gives 404; `/admin/login/` shows the sign-in form and `/admin/` redirects there. The owner deleted the bypass secret after go-live (checked on 5 December 2026: the old secret now gets the Vercel login redirect), so Claude can no longer open previews. |
| 6. First staff login | Done on 5 December 2026: one staff login on production (checked with a read-only query). Its first password was weak; the owner changed it on 5 December 2026 (auth.users updated 17:49 UTC). |
| 7. Check the preview | In progress. Done: a downloaded QR code scanned on a phone opens its menu (after fixing the Preview `SITE_URL`, which lacked `.vercel.app`); the demo order flow works on the preview and stores nothing. Still to do by the owner: a real order from a phone (see "Testing a real order" in step 7) and the rest of the step 7 list. |
| 8. Go live | Done on 5 December 2026 with the owner's go-ahead (before the real-order phone test): main fast-forwarded to `multi-restaurant` (7f3a0b8) and pushed; Vercel's production build succeeded. Checked on https://grwsure-menu.vercel.app without a bypass: presentation, /demo/, /menus/christmas/, all four Kaveri Kitchen menus, /admin/login/ (and /admin/ redirecting to it), the four demo QR codes redirecting, unknown QR and order links not found, and a demo order in a browser (nothing stored). Site URL and bypass secret done afterwards. Real-order phone test done the same day on the live address with Hotel Mano Marthadam's QR code `9kuy6byb` (Kaveri Kitchen is the demo and saves no orders): order 1, ₹225, reached production at 18:13 UTC and was marked served (read-only query). On the first try no Add buttons showed because that venue's orders were paused, which led to the paused notice below. |
| Paused-ordering notice | Built on 5 December 2026 at the owner's request: while a venue pauses orders, guests see "Ordering from the table is paused right now. Please order with our staff." The owner pushed `20261208000000_ordering_paused_notice.sql` to production, then main was fast-forwarded to ff30b2e with the owner's go-ahead; Vercel's production build succeeded and the live menus load (hotel and Kaveri show Add buttons while not paused). The notice itself was checked in the local browser test, not on the live site, since that needs a venue paused. |
| Ordering | Applied to production on 5 December 2026 (the owner ran `npx supabase db push --remote`; `migration list --remote` then showed all 6 migrations, and a read-only query found the empty orders table and the pause column). Merged into `multi-restaurant` and pushed afterwards. To test: label a QR code "Table 1", scan it, order, and accept it from the Orders tab. |
| UI redesign | Live on 6 December 2026 with the owner's go-ahead: main fast-forwarded to 1a8b614 plus a sign-in spacing fix; no migrations or environment changes. Checks and Vercel's production build passed; live pages, QR redirects and QR images checked (details in AI-HANDOFF.md, "UI redesign"). Not yet checked live: the signed-in admin and a real order with the new admin. |
| New-order alerts | Push notifications live on 6 December 2026 (main at ed6b949): the owner ran `npx supabase db push --remote` (`migration list --remote` then showed all 8 migrations) and added VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in Vercel; GitHub checks and the Vercel deployment passed. Checked live without signing in: the service worker (with its push handler), admin manifest and icons are served, the manifest link is on admin pages, guest pages load, and /admin/new-orders/ sends signed-out visitors to sign-in. On 6 December 2026 the owner followed the live test steps (turn on, Send a test, a real order to a locked Android phone, tap to open Orders) and reported them done, which also confirms the keys reached the server. Not reported separately: an iPhone from the Home Screen. |
| Team logins without email | Live on 6 December 2026 with the owner's go-ahead (main at 561fead; no migration or environment change). GitHub checks and the Vercel deployment passed; live pages load and /admin/password/ sends signed-out visitors to sign-in. Not yet used live by the owner: staff add an owner or manager from the Team tab with a temporary password shown once, and can issue a new one; the person must choose their own password at first sign-in. Managers see and are notified about only the restaurants they are added to. |
| Guest order changes | Live on 6 December 2026: guests change or cancel until the restaurant accepts, and every order gets a reference like GR-7K3M9Q. The owner ran `npx supabase db push --remote` (`migration list --remote` then showed all 9 migrations), then main was fast-forwarded to c712a6e with the owner's go-ahead; GitHub checks and the Vercel deployment passed; live pages respond and serve the new code. To try live: order from a table QR code, tap Change order, update, then Cancel order; staff see "Changed by guest" / "Cancelled by guest" and get notifications. |
| Guest discounts and insights | Live on 6 December 2026: welcome offer for a mobile number (staff confirm it at the counter), coupon codes, an Offers tab with results, and order history on the guest list. The owner ran `npx supabase db push --remote` (`migration list --remote` then showed all 10 migrations), then main was fast-forwarded to 4779103 with the owner's go-ahead; GitHub checks and the Vercel deployment passed. To try live: in a restaurant's Offers tab start a welcome offer, order from a table QR code with a mobile number, then tap Number checked on the order card. |
| Clearing discount numbers | Live on 6 December 2026: numbers on orders are erased after 30 days by a daily database job. Migration `20261212000000_clear_order_phones.sql` pushed with `npx supabase db push --remote` (at the owner's request, run by Claude); production's `cron.job` shows `grwsure-clear-order-phones` active at 30 21 * * * (03:00 India time); no orders older than 30 days held a number. |
| Tables | Live on 6 December 2026 (main at 1b068f1; migration `20261213000000_tables.sql` pushed with the one above; GitHub checks and the Vercel deployment passed): one QR code per table with printable cards, a live table board with Bill settled (one party at a time when a table is shared), moving an order to another table, and a report by table. On 6 December 2026 the owner followed the live test steps (add table codes, print the cards, order from a table card, see it on the Tables tab, accept, Bill settled) and reported them done. Afterwards, with the owner's go-ahead, the demo restaurant's four menu codes (kkmenu, kkxmas, kkindian, kkdiwali) were marked not tables on production; the demo seed does the same. Existing QR codes count as tables until unticked ("Not a table"), except the automatic "Menu" codes, which the migration marks as not tables. |
| Seats and bills | Live on 6 December 2026 (main at 41d9337; migration `20261214000000_seats_and_bills.sql` pushed by the owner; GitHub checks and the Vercel deployment passed): seats per table, a guest count per bill, bills at shared tables with friend invites, the board grouped by bill with "Settle whole table", and guests and spend per guest in History. Hotel Mano's 40 table codes were set to 4 seats afterwards, at the owner's request. Also fixed: a table code opening the list of menus keeps the table on the menu chosen. |
| Backlog items 10–14 | Built on ui-revamp, 6 December 2026; not live. Two steps. First push migrations `20261215000000_guest_reads.sql`, `20261216000000_joined_tables.sql` and `20261217000000_phone_codes.sql` (each works with the site already live; the owner runs `npx supabase db push --remote` after Claude's dry run), then fast-forward main. Once the new site is live, Claude commits `20261218000000_guest_reads_lockdown.sql` (guests stop reading the menu tables directly; the old site needed them) and the owner pushes again. Real 404s, guests reading only published menus, sharp icons, joining tables, and text-message codes for discount numbers (off until an SMS service is chosen: see "Text-message codes" below). |
| New migration | Done on 5 December 2026. `20261206000000_menu_tools.sql` (sizes, food labels, translations, menu hours, copy menu, logo, price note, billing fields, offline accounts) applied with `npx supabase db push --remote`; `migration list --remote` then showed all 5 migrations on production. The branch was pushed afterwards so Vercel rebuilds the preview. |

Keys and passwords never go in chat, commits or screenshots. Keep them in your password manager, the Vercel and Supabase dashboards, and the untracked file `.env.supabase-production`.

## 1. Create the Supabase project

1. At supabase.com, choose **New project**. Name: `grwsure-menu`. Region: **South Asia (Mumbai)**. Click **Generate a password** and save it in your password manager as the database password.
2. When the project is ready, note its **project ref**: the part of the project URL after `/project/`. It looks like `abcdefghijklmnopqrst`.

The free plan is fine for testing. It pauses after a week without visits. Move to Pro before real restaurants depend on it.

## 2. Load the database

In a terminal in this folder:

```sh
npx supabase login                                  # opens the browser once
npx supabase link --project-ref <project ref>       # asks for the database password
npx supabase db push --include-seed --dry-run       # lists the migrations and the seed; changes nothing
npx supabase db push --include-seed                 # creates the tables, rules, photo bucket and the demo restaurant
```

### Updating the database

When the branch gains a migration (a new file in `supabase/migrations/`), push it before or together with the code that needs it:

```sh
npx supabase db push --dry-run    # must list only the new migration(s)
npx supabase db push
```

Do not use `--include-seed` again: the demo restaurant already exists. Do not use `db reset` on production: it erases everything.

## 3. Sign-in settings in the Supabase dashboard

- **Authentication → Sign In / Providers**: turn **Allow new users to sign up** off. Keep **Email** on.
- **Authentication → URL Configuration**:
  - **Site URL**: the branch preview address from step 5 while testing. After going live, change it to `https://grwsure-menu.vercel.app`. Invitation and password emails link to this address.
  - **Redirect URLs**: add `https://grwsure-menu.vercel.app/**` and `https://grwsure-menu-git-*.vercel.app/**`.
- **Authentication → Emails → Templates**: Supabase lets you edit these only after custom SMTP is set up ("Set up custom SMTP to edit templates"). Do this after the email provider (see "Before real restaurants"):
  - **Invite user**: subject `You're invited to the GRWSURE menu admin`. Replace the body with the contents of `supabase/templates/invite.html`.
  - **Reset password**: subject `Reset your GRWSURE admin password`. Replace the body with `supabase/templates/recovery.html`.

  Until then, invitations and **Forgot password** don't work. The default templates link to Supabase's own verify address, which uses up the link on first open; email scanners can open it before the person does, and our /auth/confirm/ page expects our template's link. Create staff logins with passwords (step 6). For owners and managers, leave the owner email empty when adding a customer, then use the customer's **Team** tab → **Add someone with a temporary password** (since 6 December 2026): it shows a temporary password once, staff pass it on by phone or message (never in a chat with an AI assistant), and the person must choose their own when they first sign in. A person who forgets their password gets a new one from **New temporary password** on the same tab. Don't use **Invite by email** or **Email a password link** until SMTP is set up.

## 4. Keys for Vercel and for this computer

From **Project Settings → API Keys** (and **Data API** for the URL), copy:

| Name | Where it comes from |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL, `https://<project ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key (`sb_publishable_…`) |
| `SUPABASE_SECRET_KEY` | Secret key (`sb_secret_…`). Server only; never share it. |
| `FEEDBACK_HASH_SECRET` | A new value from `openssl rand -hex 32`. Don't reuse the local one. |
| `SITE_URL` | Preview: the branch preview address. Production: `https://grwsure-menu.vercel.app`. No trailing slash. |
| `VAPID_PUBLIC_KEY` | New-order notifications: the public key from `npx web-push generate-vapid-keys`. |
| `VAPID_PRIVATE_KEY` | The private key from the same run. Server only; never share it. Changing the pair means every device must turn notifications on again. |

Where to find them in Supabase: **Project Settings** (gear icon) → **API Keys**. The publishable key is under **Publishable key**; the secret key is under **Secret keys** (click the eye icon to reveal it). If only the older "anon" and "service_role" keys show, choose **Create new API keys**; the app uses the new `sb_publishable_` and `sb_secret_` keys.

In Vercel, open **Settings → Environment Variables** (lower in the settings sidebar). One dialog applies one Type and one set of Environments to every variable in it, so add them in four rounds:

1. **Config**, Production + Preview: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
2. **Secret**, Production + Preview: `SUPABASE_SECRET_KEY` and `FEEDBACK_HASH_SECRET`.
3. **Config**, Preview only: `SITE_URL` = the branch preview address.
4. **Config**, Production only: `SITE_URL` = `https://grwsure-menu.vercel.app`.

Leave Development unticked. The list should then show 6 rows.

QR codes carry `SITE_URL` exactly as typed, so check it carefully, including `.vercel.app`. After changing any variable, a new build is needed: if **Redeploy** doesn't start one, push a commit to the branch.

In **Settings → Build and Deployment**, the framework must be **Next.js**, with no override for the output directory or build command. The old static site may have set one.

On this computer, put the same URL and secret key in a file named `.env.supabase-production`. Git ignores it and Next.js never loads it. It is only used to create staff logins (step 6):

```sh
NEXT_PUBLIC_SUPABASE_URL=https://<project ref>.supabase.co
SUPABASE_SECRET_KEY=sb_secret_...
```

## 5. Preview deployment

Pushing the `multi-restaurant` branch makes Vercel build a preview. Open the deployment from **Deployments**; the branch address containing `git-` is under **Domains**. Vercel shortens long names, so here it is `grwsure-menu-git-multi-r-f993c5-aswinasvin13-gmailcoms-projects.vercel.app`. Put that address in the Preview `SITE_URL` and in the Supabase Site URL, then choose **Redeploy** on the preview.

Previews are protected by Vercel sign-in. To test on a phone, sign in to Vercel there too. For automated checks, create a secret under **Settings → Deployment Protection → Protection Bypass for Automation**. Add it to `.env.supabase-production` as `VERCEL_AUTOMATION_BYPASS_SECRET=...`, and delete it in Vercel when testing is finished.

## 6. First staff login

Until custom SMTP is set up (step 3), create the login with a password:

```sh
node --env-file=.env.supabase-production scripts/create-staff.mjs --email <your email> --password '<a strong password>'
```

Then sign in at `/admin/login/` on the preview. Once SMTP and the templates are in place, `--invite` sends an invitation instead: press **Continue** in the email, choose a password, and you're in `/admin/`.

## 7. Check the preview

Check each of these on a phone:

- The presentation and festival menus.
- `/kaveri-kitchen/` and `/q/kkmenu/`.
- In the admin: add a test customer, add dishes and a photo, publish.
- Scan the downloaded QR code.
- Send feedback from the menu, then see it under Feedback.
- Use **Forgot password** (only after SMTP and the templates are set up).

Delete the test customer afterwards.

### Testing a real order

The demo restaurant never saves orders, so use a test customer on the **Standard** plan:

1. Add dishes to its menu (at least one with a price) and **Publish**.
2. In its **QR codes** tab, under "Change label or destination", set the label to `Table 1`.
3. Open its **Orders** tab on a laptop and tap the screen once, so it may beep.
4. Download the QR code, scan it with a phone, tap **Add** on two dishes, **View order**, add a note, **Place order**. The phone shows "Order 1 · Table 1 · Sent to the restaurant".
5. Within about 10 seconds the order appears on the laptop with a beep. **Accept**: the phone changes to "Being prepared". **Served**: it changes to "Served".
6. **Pause orders**, reload the menu on the phone: the Add buttons are gone and a notice says ordering is paused. **Start taking orders** again.
7. Delete the test customer (its orders go with it).

## 8. Go live

1. Merge `multi-restaurant` into main and push. Vercel deploys production to grwsure-menu.vercel.app.
2. Change the Supabase **Site URL** to `https://grwsure-menu.vercel.app`.
3. Check the same list on the live address.

The github.io and aswinblix.dev addresses in the existing presentation QR images keep serving the old static demo.

## Billing and offboarding (staff)

Payments are tracked by hand. No payment provider is connected.

- When a restaurant pays, open the customer in the admin, then **Settings**. Set **Paid until** and add a short **Billing note**, for example "Paid ₹999 by UPI, ref …".
- `/admin/` lists **Payments to follow up**: active and trial customers whose paid-until date has passed or falls within 7 days. Nothing switches off automatically.
- To take a customer offline, set its status to **Cancelled (offline)**. Guests then see "Menu not available" with the restaurant name. Data and QR codes are kept, and setting the status back to Active brings the menus back.
- Permanent delete is in the customer's Settings, for staff only and only when the customer is cancelled. Type the name to confirm. It removes the account, its menus, feedback, guest list and uploaded photos, and cannot be undone. The demo restaurant cannot be deleted.

## Before real restaurants

- Choose the final domain. Add it in Vercel, then update `SITE_URL`, the Supabase Site URL and Redirect URLs. Print QR codes only after this.
- Set up an email provider (for example Resend or Brevo) under **Authentication → Emails → SMTP Settings**, with a sending domain whose DNS you can edit (for SPF/DKIM). Then paste the two templates (step 3). Invitations and password resets need this.
- Move to Vercel Pro, because Hobby is for non-commercial use, and to Supabase Pro for daily backups and no pausing.

## Text-message codes

Built and switched off (owner, 6 December 2026: "build it, choose later"). Until a service is set up, guests see no code option and staff confirm discount numbers at the counter. To switch it on:

1. Choose the service (2Factor, MSG91 or Twilio were discussed) and open an account. In India, business texts need a registered (DLT) sender and template unless the service provides its own; the message is in `codeMessage` in lib/sms.ts.
2. Claude adds that service's sender to `smsSender()` in lib/sms.ts, written from its own documentation, and tests it.
3. In Vercel → Settings → Environment Variables, add `SMS_PROVIDER` (the service's name as written in lib/sms.ts) and its API key, for Production. Never paste the key into chat.
4. Redeploy, then try it with a real phone: order with the welcome offer, tap "Confirm by text message", enter the code, and check the order card says "number confirmed by text".
