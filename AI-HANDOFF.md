# Coding-agent handoff

Last updated: 4 December 2026. Read this with [AGENTS.md](AGENTS.md) before changing the project. This file is repository context, not a substitute for inspecting current source and Git status.

## Project and current state

GRWSURE Smart QR Menu is a client-facing presentation with four functional, static restaurant-menu demos. The owner is presenting the concept to clients; it is not a production ordering or review platform.

- Repository: https://github.com/aswin-blix/grwsure-menu
- Branch: main
- Live presentation: https://aswin-blix.github.io/grwsure-menu/
- Standard demo: https://aswin-blix.github.io/grwsure-menu/demo/
- Event demos: /grwsure-menu/menus/christmas/, /grwsure-menu/menus/indian-special/, /grwsure-menu/menus/diwali/
- Homepage QR sections: #scan-demo and #event-menus.
- Owner's working checkout: D:\AswinBlix\Projects\others\grwsure-menu
- Last functional change before this documentation: 5bd05f9, exactly three dishes per category. That revision was deployed and its live browser checks passed. Recheck Git history and deployment status rather than assuming this remains HEAD.

Photos are deliberately placeholders; the owner will supply them later.

## Multi-restaurant branch (4 December 2026, in progress, not deployed)

Branch `multi-restaurant` turns the demo into one deployment serving many restaurants and hotels from one Supabase database. main is still the single-restaurant static demo, and "Decisions to preserve" below describes main. Do not merge this branch until hosting moves (see "Before merging").

### Owner decisions

- One deployment, one database; every customer table has account_id, enforced with row-level security. Build it as a permanent design, not a stopgap.
- Admin is a website only, built phone-first. No mobile app for admins or guests.
- Admin logins: GRWSURE staff (every account) and restaurant owners (their own account), by invitation; public sign-up is off. This default has not been overridden.
- Scope comes from the approved homepage plans, not only /demo/. Release 1: menus, festival menus, guest feedback with dish ratings, Google review button for every guest, opt-in guest list with consent and opt-out, monthly top-dishes report (Premium). Real ratings only; made-up ratings stay only on the JSON presentation demo.
- Release 2, only when a paying restaurant asks: automated WhatsApp thank-you and festival broadcasts through Meta's WhatsApp Business Platform. message_log and per-plan WhatsApp allowances exist for it; nothing sends yet.
- Three placeholder plans are seeded and editable by staff. Owners editing their own menus is unlimited; "10 changes a month" counts only changes GRWSURE staff make for them.
- The demo restaurant (kaveri-kitchen) shows the whole guest journey, including the feedback form, but never stores what visitors type.
- Still open: final domain (needed before real QR codes are printed), real pricing, the production Supabase project (Mumbai region suggested), an email provider for invitations (Supabase's built-in sender allows 2 emails an hour).

### What exists on the branch

- supabase/migrations: 20261204000000_foundation.sql (accounts, staff, memberships, plans, outlets, menus, categories, dishes, menu_versions snapshots, sold_out, qr_links, scan_daily, audit_log, publish_menu, record_scan) and 20261204010000_feedback_guests_limits.sql (plan limits, feedback, feedback_dishes, guest_contacts, message_log, submit_feedback, outlet_features, menu_dish_ratings, monthly_dish_report, opt_out, app.publish_menu_unchecked).
- Guests read only published snapshots; drafts never show. Sold-out is live, outside the snapshot. Feedback is written only by the website server (secret key) through submit_feedback, rate-limited to 3 an hour per salted address hash per restaurant.
- supabase/seed.sql is generated from content/menus/*.json by `npm run db:seed:build`; npm test fails if it is out of date. It creates the Kaveri Kitchen demo account (Premium, is_demo) with four published menus and QR codes kkmenu, kkxmas, kkindian, kkdiwali.
- next.config.ts: static export removed; cacheComponents and partialPrefetching on. Guest data is cached with `use cache` + cacheTag (tags in lib/menu-data.ts: outlet, menu, soldout, ratings) and cacheLife hours (sold-out: minutes). The admin must invalidate those tags when it changes data. On serverless hosts runtime cache entries may not persist between requests (see node_modules/next/dist/docs/app/api-reference/directives/use-cache.md); each uncached view costs two to four small queries.
- Routes: /<outlet>/ (menus currently in date), /<outlet>/<menu>/ (menu page with feedback when the plan allows), /q/<code>/ (counts the scan, 302 to the menu with ?t=<code> as the table), /optout/<token>/. /demo/ and /menus/<slug>/ still render the JSON demo for the presentation and its existing QR codes.
- Shared guest UI: components/guest/standard-menu.tsx, event-menu.tsx, feedback-form.tsx, guest.css. lib/guest-menu.mjs (snapshot to page model, prices, phone normalising, consent wording), lib/legacy-menus.mjs (JSON to the same model), lib/feedback-action.ts (server action), lib/supabase/ (clients, generated types: `npm run db:types`).
- Not built yet: the admin (next step), homepage plans read from the database, image upload, scheduled event menus in the admin, invitation emails, CI for the branch, hosting.

### Before merging

- .github/workflows/pages.yml still builds a static export for GitHub Pages; it will fail on this branch. Replace it with CI (tests, typecheck, build, test:db) and deploy the server app on Vercel (Pro for commercial use) or similar, with the environment variables in .env.example.
- Keep github.io QR destinations working (homepage QR images and any printed codes) or redirect them before switching hosts.

### Local setup on this branch

Docker must be running. From the repository root:

```sh
npm ci
npx supabase start        # first run downloads images; applies migrations and seed
cp .env.example .env.local  # fill from `npx supabase status`; FEEDBACK_HASH_SECRET = openssl rand -hex 32
npm run dev
```

`npx supabase db reset` reapplies migrations and the seed. `npx supabase stop` shuts the stack down (data is kept). Open http://localhost:3000/kaveri-kitchen/ or http://localhost:3000/q/kkmenu/.

## Decisions to preserve

1. Host on GitHub Pages. The owner offered Vercel as a fallback, but static Pages already meets the scope. Do not migrate hosting without a new request.
2. Each menu has a separate permanent URL and QR code. Editing dishes does not require a new QR. Never silently change slugs or the public domain.
3. Exactly three dishes per category, including the standard presentation preview. Current totals: standard 9, Christmas 18, Indian Special 12, Diwali 12. Highlighted specials reuse dishes, not a fourth category item. Vegetarian filtering can show fewer.
4. No search boxes. Keep category/section navigation and vegetarian filtering.
5. No review form on guest menu pages; no database, customer-data collection, ordering, payments or booking. The original presentation still has a simulated rating/thank-you preview explaining the proposed product; it does not submit anything.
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
| Shared/global presentation styles | app/globals.css |
| Standard menu page and styles | app/demo/ |
| Statically generated event routes | app/menus/[slug]/page.tsx |
| Shared event rendering / themes | app/menus/event-menu-view.tsx, app/menus/events.css |
| Menu content and editing instructions | content/menus/*.json, content/menus/README.md |
| Event registration and canonical QR URLs | lib/event-menus.mjs |
| Standard dishes, specials, computed offer | lib/demo-menu.mjs |
| Plans, presentation menu filtering, enquiry helpers | lib/content.mjs |
| Type declarations for JS data exports | lib/*.d.mts |
| Asset base-path helper | lib/assets.ts |
| Optional photo + load-error fallback | components/dish-image.tsx |
| QR collection / decorative motifs | components/event-menu-cards.tsx, components/event-motif.tsx |
| QR generation | scripts/generate-qr.mjs |
| Generated, tracked QR SVG/PNG files | public/images/*-qr.* |
| Future real dish photos | public/images/menu/ |
| Original PDF crops / local fonts | public/images/, public/fonts/ |
| Static export settings | next.config.ts |
| Publication | .github/workflows/pages.yml |

JSON imports use import attributes: with {type:"json"}. Keep the corresponding declaration files aligned with changes to exported data shapes.

The event route uses generateStaticParams and dynamicParams=false. This is a static export, not a server deployment. No API routes, server persistence or secrets are required. Motion handles animation; GSAP is not installed.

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

- npm test: content/pricing/filtering contracts, exact category counts, photo fields/paths, dish references, offer arithmetic and independent QR PNG decoding; on the multi-restaurant branch also the guest-menu model, phone and price formatting, and that supabase/seed.sql matches the JSON. Baseline: 16 passing on main, 25 on the multi-restaurant branch (4 December 2026).
- npm run typecheck: strict TypeScript.
- npm run build: produces out/. A build alone does not prove browser functionality or live deployment.
- node tests/pages-export.mjs (main only; replaced by tests/server-pages.mjs on the multi-restaurant branch): starts and stops its own static server, verifies repository-prefixed resources, QR screenshot decoding, all four menu pages, filters, absence of search/review forms, placeholders and mobile overflow; writes desktop/mobile screenshots to test-results/.
- npm run test:e2e: separate original presentation suite in tests/browser/site.spec.ts. playwright.config.ts starts/reuses a development server on port 3100. Run when presentation interactions change; unset NEXT_PUBLIC_BASE_PATH first.
- npm run test:db: applies supabase/migrations to a throwaway local Postgres (initdb, pg_ctl, psql on PATH; no Docker needed), giving each tests/db/*.test.sql file its own fresh database with tests/db/supabase-stub.sql standing in for Supabase roles and auth.uid(). Run when anything in supabase/ changes. On 4 December 2026 both files also passed against the local Supabase stack (run each after `npx supabase db reset --no-seed`).
- node tests/server-pages.mjs (multi-restaurant branch, replaces tests/pages-export.mjs): after `npm run build`, starts `next start` on port 3310 (or uses BASE_URL), loads tests/fixtures/guest-test-data.sql into local Supabase (SUPABASE_DB_URL or `supabase status`) and removes it afterwards. Covers the presentation, JSON demo menus and their QR images, the database demo restaurant, a Standard and a Basic restaurant, QR redirects, scan counts, sold-out, ratings, feedback, consent, opt-out, not-found pages and 320px layout. Passed locally on 4 December 2026.
- node --test tests/dev-origin.test.mjs: optional HMR-specific checks; requires a separately running dev server on port 3000. Use for LAN/HMR configuration changes.

Browser tests default to installed Microsoft Edge. On another machine, install a Playwright-supported browser and set PLAYWRIGHT_CHANNEL, e.g. chromium. Do not claim browser QA passed when the browser is unavailable.

No lint script is currently defined. Do not invent a successful lint result.

## Publishing and live verification

Pushing to main triggers GitHub Actions and publishes the public site. Treat a push as deployment. Follow the current user's authorization; prior successful deployments are history, not unlimited authorization for unrelated changes.

The workflow runs npm ci, unit tests, typecheck, and a static build using the base path from actions/configure-pages. It uploads out/ and deploys via actions/deploy-pages. It does not run browser tests; run those locally before publishing relevant UI changes.

```powershell
gh run list --repo aswin-blix/grwsure-menu --workflow pages.yml --limit 3 --json databaseId,status,conclusion,headSha,url
gh run watch RUN_ID --repo aswin-blix/grwsure-menu --interval 20 --exit-status
```

Select the run matching the pushed commit. A successful workflow verifies deployment; then check the actual live pages for changed behavior. Local tests do not prove a deployed page is current. Live-check the relevant dish counts, missing resources, QR destinations and mobile layout before claiming those passed in production.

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
- [QR-DEMO.md](QR-DEMO.md): menu URLs and QR lifecycle.
- [GITHUB-PAGES.md](GITHUB-PAGES.md): hosting configuration.
- [ASSETS.md](ASSETS.md): asset provenance.
- [VERIFICATION.md](VERIFICATION.md): historical checks. Older sections describe earlier builds, including removed search; they are not the current feature specification.
- [AGENTS.md](AGENTS.md): contributor rules, with a Next-generated block to preserve.

After a material change, update relevant docs and this handoff's current decisions/status. Do not update old verification claims as if they had been rerun. Record what was actually checked and distinguish local from live results.

## Paste into another coding agent

> Work in the aswin-blix/grwsure-menu repository. Read AGENTS.md, AI-HANDOFF.md and content/menus/README.md, then inspect Git status and relevant source before editing. Preserve the static GitHub Pages deployment, existing QR URLs, exactly three dishes per category, JSON editing, photo placeholders and absence of search/review forms on guest menus. Complete this task: [describe the requested change]. Run the relevant validations, update documentation, review the diff, and report local versus live verification separately. Only commit/push when authorized for this task.
