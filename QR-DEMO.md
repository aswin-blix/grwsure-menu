# Scannable restaurant menu demo

The presentation's "Scan it. Experience it." section contains a real QR code pointing to:
https://grwsure-menu.vercel.app/demo/

Until 6 December 2026 it pointed to https://aswin-blix.github.io/grwsure-menu/demo/, which keeps serving its last deployment for codes already printed.

It also provides a normal link for people already using a phone and a downloadable PNG for testing or printing. The new code is distinct from illustrative QR codes embedded in the original PDF artwork.

## Guest experience

- Kaveri Kitchen sample menu, with mobile and desktop layouts.
- Mutton Chukka Biryani (₹280) and Paneer Pepper Fry (₹180) as sample specials.
- Dish ratings and prices, all explicitly illustrative.
- Sample Veg Biryani + Paneer Pepper Fry combo: ₹299 instead of ₹340; save ₹41.
- Category filtering, vegetarian-only filtering, and a resettable empty state. Search has been removed.
- No review form, personal-data collection, ordering, payment or WhatsApp submission on this demo page.

The site now runs on Vercel (see DEPLOY.md); this demo page stays menu-only.

## Maintenance

Dish content, special selections and the sample offer are edited in content/menus/standard.json. The canonical QR destination remains in lib/demo-menu.mjs. The QR page is app/demo/, and the real QR section is in app/page.tsx.

If the public URL changes, update DEMO_MENU_URL, run npm run generate:qr, and deploy the resulting SVG and PNG together. The old QR URL will not automatically follow a new domain or repository.

The QR generator and decoder are development/test dependencies only. No third-party QR service is called.

## Verification

npm test independently decodes the generated PNG. tests/pages-export.mjs independently decodes a screenshot of the displayed SVG, navigates to the demo, checks specials/prices/offers and filters, verifies no review form, and checks 320px layouts for both the menu and presentation.

## Event menu collection

The presentation now includes three additional, independent QR cards under #event-menus:
- /menus/christmas/: red, evergreen and gold; Christmas Eve buffet.
- /menus/indian-special/: cream, olive and terracotta; Indian à la carte menu.
- /menus/diwali/: plum and gold with diya motifs; vegetarian festive menu.

Christmas is now a curated three-dish-per-category adaptation of the supplied poster, with BD 6 adult / BD 3 child sample prices. Its old 2023 date is not advertised as a current event. Indian Special adapts the second reference's categories and dishes with clearly illustrative INR prices (not currency conversions). Diwali content is illustrative. No ordering, review collection or event booking is added.

### Add or update an occasion

Edit content/menus/*.json (registered in lib/event-menus.mjs). Each entry supplies a unique lowercase hyphenated slug, theme, title, introduction, pricing, highlight and menu sections. Dish prices are optional for buffet menus. veg: true means vegetarian; false means non-vegetarian; omit it when ingredients need confirmation.

The shared route app/menus/[slug]/page.tsx statically generates every configured menu. The homepage (components/home/home.tsx) adds its QR card automatically. Reuse an existing theme or add one as five colours under `.event-menu[data-theme=…]` in components/guest/guest.css, with its card style `.event-card-…` in app/home.css; motifs are in components/event-motif.tsx. Add tests for any new theme.

Run npm run generate:qr after adding a menu or changing a slug. This writes separate SVG and PNG codes to public/images/{slug}-qr.*. Keep existing slugs to preserve printed QR links; menu content can change without reprinting its QR. Then run npm test, npm run typecheck, build with NEXT_PUBLIC_BASE_PATH=/grwsure-menu, and node tests/pages-export.mjs before publishing.

Updates require editing the source and redeploying; there is no admin editor or automatic seasonal switching. All current menus stay available at their own URLs.

For step-by-step dish, price and photo updates in GitHub, see [the menu editing guide](content/menus/README.md). Each dish has image and imageAlt fields; blank photos render placeholders.
