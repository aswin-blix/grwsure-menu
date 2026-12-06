// End-to-end admin checks against the built app and local Supabase.
//   npm run build && node tests/admin-flow.mjs
// Starts `next start` itself (or uses BASE_URL). Creates throwaway logins and an
// "Admin Test" customer, drives the admin in a phone-sized browser, checks what guests
// see, and removes everything it created. Reads invitation and reset emails from the
// local Mailpit inbox. Writes screenshots to test-results/.
import { execFileSync, spawn } from "node:child_process";
import { createECDH, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import jsQR from "jsqr";
import { chromium, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import ece from "http_ece";
import { generateVAPIDKeys } from "web-push";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const status = JSON.parse(execFileSync("npx", ["supabase", "status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
const dbUrl = process.env.SUPABASE_DB_URL || status.DB_URL;
const mailpit = status.MAILPIT_URL || "http://127.0.0.1:54324";
const sql = query => execFileSync("psql", [dbUrl, "-X", "-At", "-v", "ON_ERROR_STOP=1", "-c", query], { encoding: "utf8" }).trim();
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const STAFF = { email: "admin-test-staff@example.test", password: "StaffTest2026" };
const OWNER = { email: "admin-test-owner@example.test", password: "OwnerTest2026" };
const INVITEE = "admin-test-invitee@example.test";
const SLUG = "admin-test-bistro";

async function removePhotos(accountId) {
  // Photos sit in <account>/<dish>/<file>; storage files go through the API, not SQL.
  const bucket = admin.storage.from("dish-photos");
  const { data: dishes } = await bucket.list(accountId);
  for (const dish of dishes ?? []) {
    const { data: files } = await bucket.list(`${accountId}/${dish.name}`);
    if (files?.length) await bucket.remove(files.map(file => `${accountId}/${dish.name}/${file.name}`));
  }
}
async function cleanup() {
  for (const id of sql(`select id from public.accounts where name like 'Admin Test%'`).split("\n").filter(Boolean)) await removePhotos(id);
  sql(`delete from public.accounts where name like 'Admin Test%'`);
  sql(`delete from auth.users where email like 'admin-test-%@example.test'`);
  await fetch(`${mailpit}/api/v1/messages`, { method: "DELETE" }).catch(() => {});
}
async function createLogin({ email, password }, staff = false) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  if (staff) sql(`insert into public.staff (user_id) values ('${data.user.id}')`);
  return data.user.id;
}
async function latestLink(to) {
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent("to:" + to)}`)).json();
    if (list.messages?.length) {
      const message = await (await fetch(`${mailpit}/api/v1/message/${list.messages[0].ID}`)).json();
      const link = /href="([^"]*\/auth\/confirm\/[^"]*)"/.exec(message.HTML)?.[1];
      // The email uses the configured site address; send it to the server under test.
      if (link) return link.replace(/&amp;/g, "&").replace(/^https?:\/\/[^/]+/, base);
    }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error(`no email with a confirm link reached ${to}`);
}

// A stand-in for the browsers' push services: records what the server sends. Addresses
// under /gone/ answer 410, as a push service does for a subscription that has ended.
const pushes = [];
const pushService = createServer((request, response) => {
  const chunks = [];
  request.on("data", chunk => chunks.push(chunk));
  request.on("end", () => {
    pushes.push({ path: request.url, headers: request.headers, body: Buffer.concat(chunks) });
    response.statusCode = request.url.startsWith("/gone/") ? 410 : 201;
    response.end();
  });
});
await new Promise(resolve => pushService.listen(0, "127.0.0.1", resolve));
const pushBase = `http://127.0.0.1:${pushService.address().port}`;
// A browser's subscription: its own keys, so the test can decrypt what reaches it.
function pushDevice(path) {
  const ecdh = createECDH("prime256v1"); ecdh.generateKeys();
  const auth = randomBytes(16);
  return { endpoint: `${pushBase}/${path}`, path: `/${path}`, ecdh, auth, p256dh: ecdh.getPublicKey("base64url"), authText: auth.toString("base64url") };
}
const devices = new Map(); // path → device, to find the keys for a received push
const received = device => pushes.filter(p => p.path === device.path);
const readPush = push => {
  const device = devices.get(push.path);
  return JSON.parse(ece.decrypt(push.body, { version: "aes128gcm", privateKey: device.ecdh, authSecret: device.auth }).toString());
};
const vapid = generateVAPIDKeys();

const port = 3311;
// Messages "sent" by the local test SMS sender; the latest one for a number.
const smsLog = new URL("../test-results/sms.log", import.meta.url).pathname;
rmSync(smsLog, { force: true });
const lastSms = phone => {
  if (!existsSync(smsLog)) return "";
  const mine = readFileSync(smsLog, "utf8").trim().split("\n").filter(Boolean).map(line => JSON.parse(line)).filter(m => m.phone === phone);
  return mine.at(-1)?.message ?? "";
};
const base = process.env.BASE_URL || `http://127.0.0.1:${port}`;
let server;
if (!process.env.BASE_URL) {
  server = spawn("npx", ["next", "start", "-p", String(port), "-H", "127.0.0.1"], {
    stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey,
      // Codes by text: the local test sender writes each message to a file (lib/sms.ts).
      SMS_PROVIDER: "file", SMS_LOG_FILE: smsLog },
  });
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + "/admin/login/")).ok) break; } catch {}
    if (i > 60) throw new Error("next start did not come up");
    await new Promise(resolve => setTimeout(resolve, 500));
  }
}

await cleanup();
await createLogin(STAFF, true);
await createLogin(OWNER);
mkdirSync("test-results", { recursive: true });

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: base, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const fits = async label => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${label} must fit a phone screen`);
  const guest = async path => { const p = await context.newPage(); await p.goto(path); return p; };

  // ---- Signed out: everything leads to sign-in --------------------------------------
  await page.goto("/admin/");
  await expect(page).toHaveURL(/\/admin\/login\/$/);
  const qrFile = await fetch(`${base}/admin/00000000-0000-4000-8000-000000000000/qr/00000000-0000-4000-8000-000000000000/png/`, { redirect: "manual" });
  assert.equal(qrFile.status, 307, "signed-out file downloads redirect to sign-in");
  await page.getByLabel("Email").fill(STAFF.email);
  await page.getByLabel("Password").fill("wrong-password-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator(".admin-message.is-error")).toContainText("don't match");
  await expect(page.getByLabel("Email")).toHaveValue(STAFF.email); // fields survive a failed attempt
  await page.getByLabel("Password").fill(STAFF.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Customers" })).toBeVisible();
  await fits("Staff dashboard");

  // ---- Staff adds a customer and links an existing owner login ----------------------
  await page.getByRole("link", { name: "Add a customer" }).click();
  await page.getByLabel("Restaurant or hotel name").fill("Admin Test Bistro");
  await page.getByLabel("Plan").selectOption(await page.locator("select[name=plan] option", { hasText: "Standard" }).getAttribute("value"));
  await page.getByLabel("Web address").fill(SLUG);
  await page.getByLabel("Owner's email").fill(OWNER.email);
  await page.getByRole("button", { name: "Create customer" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Admin Test Bistro" })).toBeVisible();
  const accountId = /\/admin\/([0-9a-f-]{36})\//.exec(page.url())[1];
  assert.equal(sql(`select count(*) from public.memberships m join auth.users u on u.id = m.user_id where m.account_id = '${accountId}' and u.email = '${OWNER.email}'`), "1");

  // A reserved or taken address is refused with a clear message.
  await page.goto("/admin/accounts/new/");
  await page.getByLabel("Restaurant or hotel name").fill("Admin Test Duplicate");
  await page.getByLabel("Web address").fill(SLUG);
  await page.getByRole("button", { name: "Create customer" }).click();
  await expect(page.locator(".admin-message.is-error")).toContainText("is taken");
  await expect(page.getByLabel("Restaurant or hotel name")).toHaveValue("Admin Test Duplicate");

  // ---- Build and publish the first menu ---------------------------------------------
  await page.goto(`/admin/${accountId}/`);
  await page.getByRole("link", { name: /^Menu\b/ }).click();
  await expect(page.getByText("Start by adding a category")).toBeVisible();
  await page.getByLabel("New category").fill("Starters");
  await page.getByRole("button", { name: "Add category" }).click();
  await expect(page.getByRole("heading", { name: "Starters" })).toBeVisible();
  await expect(page.getByLabel("New category")).toHaveValue("");
  // One-tap suggestions: a name already on the menu is not offered; tapping another adds it.
  await expect(page.locator(".admin-chip", { hasText: "Starters" })).toHaveCount(0);
  await page.locator(".admin-chip", { hasText: "Desserts" }).click();
  await expect(page.getByRole("heading", { name: "Desserts" })).toBeVisible();
  await expect(page.locator(".admin-chip", { hasText: "Desserts" })).toHaveCount(0);
  assert.equal(sql(`select count(*) from public.categories where account_id = '${accountId}' and name = 'Desserts' and deleted_at is null`), "1");

  // Opens a collapsible section without toggling it shut when it is already open.
  const open = async summary => page.locator(`details:has(> summary:has-text("${summary}"))`).first().evaluate(d => { d.open = true; });
  const addDish = async (name, price, veg) => {
    await open("Add a dish to Starters");
    const form = page.locator("details:has(> summary:text('Add a dish to Starters')) form");
    await form.getByLabel("Dish name").fill(name);
    await form.getByLabel("Price (₹)").fill(price);
    await form.getByLabel("Food type").selectOption(veg);
    await form.getByRole("button", { name: "Add dish" }).click();
    await expect(form.getByRole("status")).toContainText(`Added "${name}"`);
    // The form stays open, empty and ready for the next dish.
    await expect(form.getByLabel("Dish name")).toHaveValue("");
    await expect(form.getByLabel("Dish name")).toBeFocused();
  };
  await addDish("Gobi 65", "150", "veg");
  await addDish("Chicken 65", "₹1,190.50", "nonveg");
  await expect(page.locator(".admin-dish")).toHaveCount(2);
  await expect(page.getByText("Guests don't see your latest changes yet")).toBeVisible();
  await fits("Menu editor");
  await page.screenshot({ path: "test-results/admin-editor-phone.png", fullPage: true });

  // A bad price keeps what was typed and explains.
  await open("Add a dish to Starters");
  const addForm = page.locator("details:has(> summary:text('Add a dish to Starters')) form");
  await addForm.getByLabel("Dish name").fill("Fish Fry");
  await addForm.getByLabel("Price (₹)").fill("twelve");
  await addForm.getByRole("button", { name: "Add dish" }).click();
  await expect(addForm.getByRole("alert")).toContainText("as a number");
  await expect(addForm.getByLabel("Dish name")).toHaveValue("Fish Fry");

  // ---- A dish photo: a large phone-sized picture is shrunk before upload ------------
  const big = new PNG({ width: 2400, height: 1800 });
  for (let i = 0; i < big.data.length; i += 4) { big.data[i] = (i / 4) % 251; big.data[i + 1] = 120; big.data[i + 2] = (i / 9600) % 255; big.data[i + 3] = 255; }
  const bigPng = PNG.sync.write(big);
  await open("Edit Gobi 65");
  const photoForm = page.locator(".admin-photo").first();
  await photoForm.locator("input[type=file]").setInputFiles({ name: "gobi.png", mimeType: "image/png", buffer: bigPng });
  await photoForm.getByLabel(/Photo description/).fill("Gobi 65 with curry leaves");
  await photoForm.getByRole("button", { name: "Save photo" }).click();
  await expect(page.locator(".admin-photo").first().getByRole("status")).toContainText("Photo saved");
  const stored = sql(`select image_path from public.dishes where account_id = '${accountId}' and name = 'Gobi 65'`);
  assert.match(stored, new RegExp(`^${accountId}/[0-9a-f-]{36}/[0-9a-f]{12}\\.webp$`), "stored as WebP in the account folder");
  const photoAddress = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/dish-photos/${stored}`;
  const photoFile = await fetch(photoAddress);
  assert.equal(photoFile.status, 200);
  const photoBytes = Buffer.from(await photoFile.arrayBuffer());
  assert.ok(photoBytes.length < bigPng.length / 4 && photoBytes.length < 2 * 1024 * 1024, `resized before upload (${photoBytes.length} of ${bigPng.length} bytes)`);
  assert.equal(photoBytes.subarray(0, 4).toString("latin1") + photoBytes.subarray(8, 12).toString("latin1"), "RIFFWEBP", "a real WebP file");
  await expect(page.locator(".admin-dish").filter({ hasText: "Gobi 65" }).locator(".admin-thumb")).toHaveAttribute("src", photoAddress);
  // Description alone can be changed without a new file.
  await open("Edit Gobi 65");
  await page.locator(".admin-photo").first().getByLabel(/Photo description/).fill("Crisp gobi 65");
  await page.locator(".admin-photo").first().getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".admin-photo").first().getByRole("status")).toContainText("Description saved");
  // A file that is not a picture is refused in the browser with a clear message.
  await open("Edit Chicken 65");
  const chickenPhoto = page.locator(".admin-photo").nth(1);
  await chickenPhoto.locator("input[type=file]").setInputFiles({ name: "notes.png", mimeType: "image/png", buffer: Buffer.from("not an image") });
  await chickenPhoto.getByRole("button", { name: "Save photo" }).click();
  await expect(chickenPhoto.getByRole("alert")).toContainText("couldn't be read");

  // Not published yet: guests get "not found".
  // Streamed pages send "not found" in the body after the 200 shell, like the guest pages.
  assert.match(await (await fetch(`${base}/${SLUG}/menu/`)).text(), /could not be found/i, "a draft menu is not public");

  // Preview shows the draft with the guest design.
  await page.getByRole("link", { name: "Preview" }).click();
  await expect(page.getByRole("note")).toContainText("Preview");
  await expect(page.locator(".restaurant-dish")).toHaveCount(2);
  await expect(page.locator(".restaurant-dish").filter({ hasText: "Gobi 65" }).locator("img")).toHaveAttribute("alt", "Crisp gobi 65");
  await page.getByRole("link", { name: "Back to editing" }).click();

  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.locator(".admin-sticky-publish").getByRole("status")).toContainText("Published");
  await expect(page.getByText("Guests see this menu as it is now.")).toBeVisible();
  let guestPage = await guest(`/${SLUG}/menu/`);
  await expect(guestPage.locator(".restaurant-dish")).toHaveCount(2);
  await expect(guestPage.locator(".restaurant-dish").filter({ hasText: "Chicken 65" })).toContainText("₹1,190.5");
  const guestPhoto = guestPage.locator(".restaurant-dish").filter({ hasText: "Gobi 65" }).locator("img");
  await expect(guestPhoto).toHaveAttribute("src", photoAddress);
  await guestPhoto.scrollIntoViewIfNeeded();
  await expect.poll(() => guestPhoto.evaluate(img => img.complete ? img.naturalWidth : 0)).toBe(1200);
  await expect(guestPage.locator(".restaurant-dish").filter({ hasText: "Chicken 65" }).locator(".dish-image[data-placeholder=true]")).toHaveCount(1);
  await guestPage.close();

  // Removing a photo clears the dish but keeps the file: the live version still shows it.
  await open("Edit Gobi 65");
  page.once("dialog", d => d.accept());
  await page.locator(".admin-dish").filter({ hasText: "Gobi 65" }).getByRole("button", { name: "Remove photo" }).click();
  await expect(page.locator(".admin-dish").filter({ hasText: "Gobi 65" }).locator(".admin-thumb")).toHaveCount(0);
  assert.equal(sql(`select coalesce(image_path, 'none') from public.dishes where account_id = '${accountId}' and name = 'Gobi 65'`), "none");
  assert.equal((await fetch(photoAddress)).status, 200, "the published version's photo still loads");

  // ---- Sold out shows at once; other edits wait for publishing ----------------------
  await page.getByRole("button", { name: "Gobi 65 sold out" }).click();
  await expect(page.getByRole("button", { name: "Gobi 65 sold out" })).toHaveAttribute("aria-pressed", "true");
  guestPage = await guest(`/${SLUG}/menu/`);
  await expect(guestPage.locator(".restaurant-dish.sold-out")).toContainText("Gobi 65");
  await guestPage.close();

  await open("Edit Chicken 65");
  const editForm = page.locator("details:has(> summary:has-text('Edit Chicken 65')) form").first();
  await editForm.getByLabel("Price (₹)").fill("210");
  await editForm.getByRole("button", { name: "Save dish" }).click();
  await expect(editForm.getByRole("status")).toContainText("Saved");
  guestPage = await guest(`/${SLUG}/menu/`);
  await expect(guestPage.locator(".restaurant-dish").filter({ hasText: "Chicken 65" })).toContainText("₹1,190.5");
  await guestPage.close();
  await expect(page.getByText("Guests don't see your latest changes yet")).toBeVisible();
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Guests see this menu as it is now.")).toBeVisible();
  guestPage = await guest(`/${SLUG}/menu/`);
  await expect(guestPage.locator(".restaurant-dish").filter({ hasText: "Chicken 65" })).toContainText("₹210");
  await guestPage.close();

  // Roll back to version 1.
  await open("Published versions");
  page.once("dialog", d => d.accept());
  await page.getByRole("button", { name: "Make live" }).click();
  // The row itself turns into the "Live" label.
  await expect(page.getByRole("listitem").filter({ hasText: "Version 1" }).getByText("Live", { exact: true })).toBeVisible();
  guestPage = await guest(`/${SLUG}/menu/`);
  await expect(guestPage.locator(".restaurant-dish").filter({ hasText: "Chicken 65" })).toContainText("₹1,190.5");
  await guestPage.close();

  // ---- Menu tools: many dishes at once, sizes, labels, translations, moving -----------
  const menuEditor = page.url();
  const dishCount = () => Number(sql(`select count(*) from public.dishes where account_id = '${accountId}' and deleted_at is null`));
  await open("Add many dishes at once");
  const bulk = page.locator("details:has(> summary:has-text('Add many dishes at once')) form");
  // One bad line: nothing is added, the text stays and the line is named.
  await bulk.locator("textarea[name=dishes]").fill("Biryani:\nChicken Biryani | Half 180 / Full 320 | non-veg\nMutton Biryani | lots | non-veg");
  await bulk.getByRole("button", { name: "Add dishes" }).click();
  await expect(bulk.getByRole("alert")).toContainText("Line 3");
  await expect(bulk.locator("textarea[name=dishes]")).toHaveValue(/Mutton Biryani \| lots/);
  assert.equal(dishCount(), 2, "a refused list adds nothing");
  assert.equal(sql(`select count(*) from public.categories where account_id = '${accountId}' and name = 'Biryani'`), "0", "nor its categories");
  await bulk.locator("textarea[name=dishes]").fill("Biryani:\nChicken Biryani | Half 180 / Full 320 | non-veg | Slow-cooked\nEgg Biryani | 160 | egg\nVeg Biryani | 150 | veg");
  await bulk.getByRole("button", { name: "Add dishes" }).click();
  await expect(bulk.getByRole("status")).toContainText("Added 3 dishes and 1 new category");
  await expect(page.getByRole("heading", { name: "Biryani" })).toBeVisible();
  assert.equal(dishCount(), 5);
  assert.equal(sql(`select options::text from public.dishes where account_id = '${accountId}' and name = 'Chicken Biryani'`), '[{"label": "Half", "price": 180}, {"label": "Full", "price": 320}]');
  // A dish already on the menu is refused rather than doubled.
  await open("Add many dishes at once");
  await bulk.locator("textarea[name=dishes]").fill("Biryani:\nVeg Biryani | 150 | veg");
  await bulk.getByRole("button", { name: "Add dishes" }).click();
  await expect(bulk.getByRole("alert")).toContainText("Already on this menu: Veg Biryani");
  assert.equal(dishCount(), 5);

  await open("Edit Chicken 65");
  const chicken = page.locator("details:has(> summary:has-text('Edit Chicken 65')) form").first();
  await chicken.locator("details.admin-subsection:has(> summary:has-text('Labels'))").evaluate(d => { d.open = true; });
  await chicken.getByLabel("Spicy", { exact: true }).check();
  await chicken.locator("details.admin-subsection:has(> summary:has-text('Translations'))").evaluate(d => { d.open = true; });
  await chicken.getByLabel("Name in Tamil").fill("சிக்கன் 65");
  await chicken.getByLabel("Category").selectOption({ label: "Biryani" });
  await chicken.getByRole("button", { name: "Save dish" }).click();
  // The page goes to the dish in its new category, marked "Moved here".
  await expect(page).toHaveURL(/\?moved=[0-9a-f-]{36}#dish-/);
  await expect(page.locator(".admin-category").filter({ has: page.getByRole("heading", { name: "Biryani" }) }).locator(".admin-dish").filter({ hasText: "Chicken 65" })).toContainText("Moved here");
  assert.equal(sql(`select c.name || '|' || array_to_string(d.tags, ',') || '|' || (d.translations #>> '{ta,name}') from public.dishes d join public.categories c on c.id = d.category_id where d.account_id = '${accountId}' and d.name = 'Chicken 65'`), "Biryani|spicy|சிக்கன் 65");
  // Bad sizes are explained.
  await open("Edit Egg Biryani");
  const egg = page.locator("details:has(> summary:has-text('Edit Egg Biryani')) form").first();
  await egg.locator("details.admin-subsection:has(> summary:has-text('Sizes'))").evaluate(d => { d.open = true; });
  await egg.getByLabel("Sizes").fill("Half |");
  await egg.getByRole("button", { name: "Save dish" }).click();
  await expect(egg.getByRole("alert")).toContainText('give "Half" a price');

  // ---- Venue: price note and logo show to guests at once ---------------------------------
  await page.goto(`/admin/${accountId}/settings/`);
  await page.getByLabel("Price note").fill("Prices exclude 5% GST");
  await page.getByRole("button", { name: "Save venue" }).click();
  await expect(page.locator(".admin-message").filter({ hasText: "Saved" })).toBeVisible();
  const logoImage = new PNG({ width: 900, height: 900 });
  for (let i = 0; i < logoImage.data.length; i += 4) { logoImage.data[i] = 32; logoImage.data[i + 1] = 79; logoImage.data[i + 2] = 62; logoImage.data[i + 3] = (i / 4) % 900 < 450 ? 255 : 0; }
  await page.locator(".admin-photo input[type=file]").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG.sync.write(logoImage) });
  await page.getByRole("button", { name: "Save logo" }).click();
  await expect(page.locator(".admin-photo").getByRole("status")).toContainText("Logo saved");
  const logoPath = sql(`select logo_path from public.outlets where account_id = '${accountId}'`);
  assert.match(logoPath, new RegExp(`^${accountId}/[0-9a-f-]{36}/logo-[0-9a-f]{12}\\.(webp|png)$`), "logo stored in the account folder");
  await fits("Settings with logo");

  // ---- Publish; the guest picks Tamil, sees sizes, labels, price note and logo ------------
  await page.goto(menuEditor);
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Guests see this menu as it is now.")).toBeVisible();
  guestPage = await guest(`/${SLUG}/menu/`);
  await expect(guestPage.locator(".restaurant-logo")).toHaveAttribute("src", new RegExp(logoPath.replace(/[.]/g, "\\.") + "$"));
  await expect(guestPage.locator(".price-note")).toHaveText("Prices exclude 5% GST");
  const biryani = guestPage.locator(".restaurant-dish").filter({ hasText: "Chicken Biryani" });
  await expect(biryani).toContainText("Half ₹180 · Full ₹320");
  await expect(guestPage.locator(".restaurant-dish").filter({ hasText: "Egg Biryani" }).locator(".dish-tag")).toHaveText("Contains egg");
  await guestPage.getByLabel("Vegetarian only").check();
  await expect(guestPage.locator(".restaurant-dish").filter({ hasText: "Egg Biryani" })).toHaveCount(0); // egg is not vegetarian
  await expect(guestPage.locator(".restaurant-dish").filter({ hasText: "Veg Biryani" })).toHaveCount(1);
  await guestPage.getByLabel("Vegetarian only").uncheck();
  await guestPage.getByRole("button", { name: /Tamil/ }).click();
  const tamil = guestPage.locator(".restaurant-dish").filter({ hasText: "சிக்கன் 65" });
  await expect(tamil.locator("h3 [lang=ta]")).toHaveText("சிக்கன் 65");
  await expect(tamil.locator(".dish-english")).toHaveText("Chicken 65"); // English name kept for ordering
  await expect(tamil.locator(".dish-tag")).toHaveText("Spicy");
  await guestPage.reload();
  await expect(guestPage.getByRole("button", { name: /Tamil/ })).toHaveAttribute("aria-pressed", "true"); // remembered
  await guestPage.getByRole("button", { name: "English" }).click();
  await expect(guestPage.locator(".restaurant-dish h3").filter({ hasText: "Chicken 65" })).toHaveCount(1);
  assert.equal(await guestPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "guest menu with sizes fits a phone");
  await guestPage.close();

  // ---- Daily hours decide the venue's menu list; the menu's own link keeps working -------
  const hourNow = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const at = h => String(h % 24).padStart(2, "0") + ":00";
  await open("Menu details");
  await page.getByLabel("Daily from").fill(at(hourNow + 2));
  await page.getByLabel("Daily until").fill(at(hourNow + 3));
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.locator("details:has(> summary:has-text('Menu details')) .admin-message")).toContainText("Saved");
  // Saved hours are a draft like any change: guests still see the menu until Publish.
  guestPage = await guest(`/${SLUG}/`);
  await expect(guestPage.getByRole("link", { name: /Menu/ })).toBeVisible();
  await guestPage.close();
  await expect(page.getByText("Guests don't see your latest changes yet.")).toBeVisible();
  await page.getByRole("button", { name: "Publish" }).click();
  // Wait for this publish itself (an earlier "Published" message may still be on the page).
  await expect(page.getByText("Guests see this menu as it is now.")).toBeVisible();
  assert.equal(sql(`select shown_from::text from public.guest_menus('${SLUG}')`), `${at(hourNow + 2)}:00`);
  guestPage = await guest(`/${SLUG}/`);
  await expect(guestPage.getByText("The menu will be available here soon.")).toBeVisible();
  await guestPage.goto(`/${SLUG}/menu/`);
  await expect(guestPage.locator(".restaurant-dish").first()).toBeVisible();
  await guestPage.close();
  await open("Menu details");
  await page.getByLabel("Daily until").fill("");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.locator("details:has(> summary:has-text('Menu details')) .admin-message")).toContainText("both daily times");
  await page.getByLabel("Daily from").fill("");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.locator("details:has(> summary:has-text('Menu details')) .admin-message")).toContainText("Saved");
  await expect(page.getByText("Guests don't see your latest changes yet.")).toBeVisible();
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Guests see this menu as it is now.")).toBeVisible();
  guestPage = await guest(`/${SLUG}/`);
  await expect(guestPage.getByRole("link", { name: /Menu/ })).toBeVisible();
  await guestPage.close();

  // ---- Copy the menu as a draft ------------------------------------------------------------
  await open("Copy this menu");
  await page.getByLabel("Title of the copy").fill("Admin Test Copy");
  await page.getByRole("button", { name: "Make a copy" }).click();
  await expect(page.getByText("This is a copy, saved as a draft.")).toBeVisible();
  await expect(page.locator(".admin-dish:visible")).toHaveCount(5); // the previous page stays hidden in the document
  assert.equal(sql(`select count(*) from public.menus where account_id = '${accountId}' and slug = 'admin-test-copy' and published_version_id is null`), "1");

  // ---- A new menu from the New menu page ---------------------------------------------------
  await page.goto(`/admin/${accountId}/menus/new/`);
  await page.getByLabel("Menu name").fill("Admin Test Lunch");
  await page.getByLabel("Everyday menu").check();
  await fits("New menu");
  // Dates the wrong way round are refused and the name stays.
  await page.locator("details:has(> summary:has-text('More options'))").evaluate(d => { d.open = true; });
  await page.getByLabel("Shown from").fill("2027-01-10");
  await page.getByLabel("Shown until").fill("2027-01-05");
  await page.getByRole("button", { name: "Create menu" }).click();
  await expect(page.locator(".admin-message.is-error")).toContainText("on or after the first day");
  await expect(page.getByLabel("Menu name")).toHaveValue("Admin Test Lunch");
  await page.getByLabel("Shown until").fill("");
  await page.getByRole("button", { name: "Create menu" }).click();
  await expect(page.getByText("Start by adding a category")).toBeVisible();
  assert.equal(sql(`select kind || '|' || theme || '|' || starts_on from public.menus where account_id = '${accountId}' and slug = 'admin-test-lunch'`), "standard|classic|2027-01-10");

  // ---- Billing: overdue customers are listed; cancelling takes the menus offline ----------
  await page.goto(`/admin/${accountId}/settings/`);
  await page.getByLabel("Paid until").fill("2026-01-31");
  await page.getByLabel("Billing note").fill("Monthly, UPI");
  await page.getByLabel("Status").selectOption("active");
  await page.getByRole("button", { name: "Save account" }).click();
  await expect(page.locator("#account-heading ~ form .admin-message")).toHaveText("Saved.");
  await page.goto("/admin/");
  await expect(page.getByRole("region", { name: "Payments to follow up" })).toContainText("Admin Test Bistro");
  await page.goto(`/admin/${accountId}/settings/`);
  await page.getByLabel("Status").selectOption("cancelled");
  await page.getByRole("button", { name: "Save account" }).click();
  await expect(page.locator(".admin-message").filter({ hasText: "offline" })).toBeVisible();
  guestPage = await guest(`/${SLUG}/menu/`);
  await expect(guestPage.getByRole("heading", { name: "Menu not available" })).toBeVisible();
  await expect(guestPage.locator(".restaurant-dish")).toHaveCount(0);
  await guestPage.goto(`/${SLUG}/`);
  await expect(guestPage.getByRole("heading", { name: "Menu not available" })).toBeVisible();
  await guestPage.close();
  await page.getByLabel("Status").selectOption("active");
  await page.getByRole("button", { name: "Save account" }).click();
  await expect(page.locator(".admin-message").filter({ hasText: "back online" })).toBeVisible();
  guestPage = await guest(`/${SLUG}/menu/`);
  await expect(guestPage.locator(".restaurant-dish").first()).toBeVisible();
  await guestPage.close();

  // ---- Deleting a customer: only once cancelled, and only with the name typed ---------------
  await page.goto("/admin/accounts/new/");
  await page.getByLabel("Restaurant or hotel name").fill("Admin Test Gone");
  await page.getByLabel("Web address").fill("admin-test-gone");
  await page.getByRole("button", { name: "Create customer" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Admin Test Gone" })).toBeVisible();
  const goneId = /\/admin\/([0-9a-f-]{36})\//.exec(page.url())[1];
  await page.goto(`/admin/${goneId}/settings/`);
  await expect(page.getByText("first set the status to Cancelled")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete for good" })).toHaveCount(0);
  await page.getByLabel("Status").selectOption("cancelled");
  await page.getByRole("button", { name: "Save account" }).click();
  await expect(page.locator(".admin-message").filter({ hasText: "offline" })).toBeVisible();
  await page.reload();
  await page.getByLabel(/to confirm/).fill("Admin Test G");
  page.once("dialog", d => d.accept());
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page.locator(".admin-message.is-error")).toContainText("exactly");
  await page.getByLabel(/to confirm/).fill("Admin Test Gone");
  page.once("dialog", d => d.accept());
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page.getByText("The customer and all their data were deleted.")).toBeVisible();
  assert.equal(sql(`select count(*) from public.accounts where id = '${goneId}'`), "0");
  assert.equal(sql("select count(*) from public.outlets where slug = 'admin-test-gone'"), "0");
  await page.goto(menuEditor);

  // ---- QR codes: scan target, counted scans, print file -----------------------------
  await page.goto(`/admin/${accountId}/qr/`);
  const code = sql(`select code from public.qr_links where account_id = '${accountId}'`);
  const scan = await fetch(`${base}/q/${code}/`, { redirect: "manual" });
  assert.equal(scan.headers.get("location"), `/${SLUG}/menu/?t=${code}`);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download PNG" }).click();
  const png = PNG.sync.read(Buffer.from(await (await download).createReadStream().then(s => s.toArray()).then(chunks => Buffer.concat(chunks))));
  assert.equal(jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data, `${base}/q/${code}/`, "the printed QR opens the short link");
  await page.reload();
  await expect(page.getByText(/1 scans, 1 in the last 30 days/)).toBeVisible();
  await fits("QR codes");

  // ---- Guest feedback reaches the owner's lists ---------------------------------------
  guestPage = await guest(`/${SLUG}/menu/?t=${code}`);
  await guestPage.getByRole("radiogroup", { name: "Overall rating" }).getByRole("radio", { name: "4 stars" }).click();
  await guestPage.getByLabel(/What did you love/).fill("Crispy gobi, lovely service");
  await guestPage.getByLabel("Mobile number").fill("98765 43210");
  await guestPage.getByLabel(/I agree/).check();
  await guestPage.getByRole("button", { name: "Send feedback" }).click();
  await expect(guestPage.getByRole("heading", { name: /Thank you for visiting/ })).toBeVisible();
  await guestPage.close();

  // ---- Ordering from the table: guest orders, the restaurant accepts and serves -----------
  const firstLabel = sql(`select label from public.qr_links where account_id = '${accountId}'`);
  sql(`update public.qr_links set label = 'Table 7' where account_id = '${accountId}'`);
  sql(`delete from public.sold_out where account_id = '${accountId}'`);
  // The owner waits on another admin page; its first check finds nothing new to announce.
  assert.equal((await fetch(`${base}/admin/new-orders/`, { redirect: "manual" })).status, 307, "signed-out order checks go to sign-in");
  const firstCheck = page.waitForResponse(r => r.url().endsWith("/admin/new-orders/"));
  await page.goto(`/admin/${accountId}/qr/`);
  assert.deepEqual(await (await firstCheck).json(), { orders: [] });
  await expect(page.locator(".admin-alert")).toHaveCount(0);
  // Devices with notifications on: staff, the owner, a manager of this restaurant, a manager
  // of another restaurant, and one of staff's whose subscription has ended.
  const MANAGER = { email: "admin-test-manager@example.test", password: "ManagerTest2026" };
  const OTHER = { email: "admin-test-other@example.test", password: "OtherTest2026" };
  const managerId = await createLogin(MANAGER), otherId = await createLogin(OTHER);
  sql(`insert into public.memberships (account_id, user_id, role) values ('${accountId}', '${managerId}', 'manager')`);
  sql(`with a as (insert into public.accounts (name, status) values ('Admin Test Other', 'active') returning id) insert into public.memberships (account_id, user_id, role) select id, '${otherId}', 'manager' from a`);
  const userId = email => sql(`select id from auth.users where email = '${email}'`);
  const phones = { staff: pushDevice("push/staff"), owner: pushDevice("push/owner"), manager: pushDevice("push/manager"), other: pushDevice("push/other"), ended: pushDevice("gone/staff") };
  const owners = { staff: userId(STAFF.email), owner: userId(OWNER.email), manager: managerId, other: otherId, ended: userId(STAFF.email) };
  for (const [who, d] of Object.entries(phones)) {
    devices.set(d.path, d);
    sql(`insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, device) values ('${d.endpoint}', '${owners[who]}', '${d.p256dh}', '${d.authText}', 'Test ${who}')`);
  }
  // Without a table code a real restaurant's menu explains how to order and offers no buttons.
  guestPage = await guest(`/${SLUG}/menu/`);
  await expect(guestPage.getByText("To order, scan the QR code on your table.")).toBeVisible();
  await expect(guestPage.locator(".order-add-button")).toHaveCount(0);
  await guestPage.close();
  guestPage = await guest(`/${SLUG}/menu/?t=${code}`);
  const vegCard = guestPage.locator(".restaurant-dish").filter({ hasText: "Veg Biryani" });
  await vegCard.getByRole("button", { name: "Add Veg Biryani" }).click();
  await vegCard.getByRole("button", { name: "One more Veg Biryani" }).click();
  const biryaniCard = guestPage.locator(".restaurant-dish").filter({ has: guestPage.getByRole("heading", { name: "Chicken Biryani", exact: true }) });
  await biryaniCard.getByRole("button", { name: "Add Chicken Biryani (Full)" }).click();
  await expect(guestPage.locator(".order-bar")).toContainText("3 items · ₹620");
  await fits("Guest menu with an order");
  await guestPage.screenshot({ path: "test-results/guest-menu-order-bar.png" });
  // The sheet closes with Escape and with its close button, and the basket stays.
  await guestPage.locator(".order-bar").click();
  await expect(guestPage.getByRole("dialog", { name: "Your order" })).toBeVisible();
  await guestPage.screenshot({ path: "test-results/guest-order-sheet.png" });
  await guestPage.keyboard.press("Escape");
  await expect(guestPage.getByRole("dialog", { name: "Your order" })).toBeHidden();
  await guestPage.locator(".order-bar").click();
  await guestPage.getByRole("dialog", { name: "Your order" }).getByRole("button", { name: "Close" }).click();
  await expect(guestPage.getByRole("dialog", { name: "Your order" })).toBeHidden();
  await expect(guestPage.locator(".order-bar")).toContainText("3 items · ₹620");
  // The basket survives a reload in the same tab, without the table code in the address.
  await guestPage.goto(`/${SLUG}/menu/`);
  await expect(guestPage.locator(".order-bar")).toContainText("3 items · ₹620");
  // Someone marks a dish sold out while the guest decides: the order is refused, nothing saved.
  await guestPage.locator(".order-bar").click();
  const sheet = guestPage.getByRole("dialog", { name: "Your order" });
  await sheet.getByLabel(/Your name/).fill("Asha");
  await sheet.getByLabel(/Anything the kitchen/).fill("Less spicy please");
  sql(`insert into public.sold_out (dish_id, account_id) select id, account_id from public.dishes where account_id = '${accountId}' and name = 'Veg Biryani' and deleted_at is null`);
  await sheet.getByRole("button", { name: /Place order · ₹620/ }).click();
  await expect(sheet.getByRole("alert")).toContainText("Veg Biryani is sold out");
  assert.equal(sql(`select count(*) from public.orders where account_id = '${accountId}'`), "0");
  sql(`delete from public.sold_out where account_id = '${accountId}'`);
  await sheet.getByRole("button", { name: /Place order/ }).click();
  await expect(guestPage).toHaveURL(/\/order\/[0-9a-f-]{36}\/$/);
  await expect(guestPage.getByRole("heading", { name: "Order 1" })).toBeVisible();
  await expect(guestPage.getByText("Table 7")).toBeVisible();
  await expect(guestPage.getByRole("status")).toContainText("Sent to the restaurant");
  await expect(guestPage.locator(".order-items")).toContainText("1 × Chicken Biryani (Full)");
  await fits("Order status");
  // The order sheet must not stay open behind the status page, where it would block taps.
  await expect(guestPage.locator("dialog[open]")).toHaveCount(0);
  await guestPage.screenshot({ path: "test-results/guest-order-status.png", fullPage: true });
  assert.equal(sql(`select total || '|' || table_label || '|' || guest_name || '|' || note || '|' || status from public.orders where account_id = '${accountId}'`), "620.00|Table 7|Asha|Less spicy please|new");
  // Every order has a lasting reference, shown to the guest.
  const reference = sql(`select reference from public.orders where account_id = '${accountId}' and number = 1`);
  assert.match(reference, /^GR-[A-Z2-9]{6}$/);
  await expect(guestPage.locator(".order-ref")).toHaveText(`Ref ${reference}`);
  await expect(guestPage.getByRole("button", { name: "Change order" })).toBeVisible();
  await expect(guestPage.getByRole("button", { name: "Cancel order" })).toBeVisible();
  const statusPath = new URL(guestPage.url()).pathname;

  // Web Push: the restaurant's team and staff get the order on their devices, encrypted for
  // each; the other restaurant's manager gets nothing; an ended subscription is forgotten.
  if (server) {
    await expect.poll(() => ["staff", "owner", "manager", "ended"].every(w => received(phones[w]).length === 1), { timeout: 15_000 }).toBe(true);
    const push = received(phones.staff)[0];
    assert.deepEqual(readPush(push), {
      title: "New order #1 · Table 7", body: `Admin Test Bistro: 2× Veg Biryani, 1× Chicken Biryani (Full) · ${reference}`,
      url: `/admin/${accountId}/orders/`, tag: readPush(push).tag,
    });
    assert.match(readPush(push).tag, /^grwsure-order-[0-9a-f-]{36}$/);
    assert.equal(readPush(received(phones.manager)[0]).title, "New order #1 · Table 7");
    assert.match(push.headers.authorization, /^vapid t=.+, k=/);
    assert.equal(push.headers.urgency, "high");
    assert.equal(push.headers.ttl, "1800");
    assert.equal(push.headers["content-encoding"], "aes128gcm");
    await new Promise(resolve => setTimeout(resolve, 1000));
    assert.equal(received(phones.other).length, 0, "a manager of another restaurant gets no push");
    await expect.poll(() => sql(`select count(*) from public.push_subscriptions where endpoint = '${phones.ended.endpoint}'`)).toBe("0");
    assert.equal(sql(`select count(*) from public.push_subscriptions where endpoint like '${pushBase}/push/%'`), "4");
  }
  // The other restaurant's manager doesn't see the order on screen either.
  const otherContext = await browser.newContext({ baseURL: base });
  const otherPage = await otherContext.newPage();
  await otherPage.goto("/admin/login/");
  await otherPage.getByLabel("Email").fill(OTHER.email);
  await otherPage.getByLabel("Password").fill(OTHER.password);
  await otherPage.getByRole("button", { name: "Sign in" }).click();
  await expect(otherPage.getByRole("heading", { level: 1, name: "Admin Test Other" })).toBeVisible();
  assert.deepEqual(await (await otherContext.request.get("/admin/new-orders/")).json(), { orders: [] });
  await otherContext.close();

  // New-order alert on the page the owner has open: banner with table and dishes, the count
  // beside Orders and in the tab title, and a button to the Orders screen.
  // The guest's page was in front; coming back to the admin tab checks at once.
  await page.bringToFront();
  const alert = page.locator(".admin-alert");
  await expect(alert).toContainText("New order #1 · Table 7", { timeout: 20_000 });
  await expect(alert).toContainText("2× Veg Biryani, 1× Chicken Biryani (Full)");
  await expect(page.locator(".admin-tabbar").getByRole("link", { name: /Orders/ })).toContainText("1 new");
  await expect(page).toHaveTitle(/^\(1\) /);
  await fits("New-order alert");
  await page.screenshot({ path: "test-results/admin-order-alert-phone.png" });
  await alert.getByRole("link", { name: "Open orders" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/${accountId}/orders/$`));
  await expect(alert).toHaveCount(0);
  // Reloading does not announce the same order again.
  await page.reload();
  await page.waitForResponse(r => r.url().endsWith("/admin/new-orders/"));
  await expect(alert).toHaveCount(0);
  await expect(page.locator(".admin-tabbar").getByRole("link", { name: /Orders/ })).toContainText("1 new");
  // The offer of system notifications stays away once declined.
  const offer = page.locator(".admin-alerts-prompt");
  await expect(offer.getByRole("button", { name: "Turn on" })).toBeVisible();
  await offer.getByRole("button", { name: "Not now" }).click();
  await expect(offer).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".admin-order").first()).toBeVisible();
  await expect(offer).toHaveCount(0);
  // Alerts reach the pages outside one restaurant too: staff on the customer list hear of a
  // new order and see which restaurant it is for.
  await page.bringToFront();
  await page.goto("/admin/");
  await page.waitForResponse(r => r.url().endsWith("/admin/new-orders/"));
  await expect(alert).toHaveCount(0);
  const outletId = sql(`select id from public.outlets where account_id = '${accountId}' and deleted_at is null order by name limit 1`);
  const secondId = sql(`with o as (insert into public.orders (account_id, outlet_id, number, table_label, total, client_hash) values ('${accountId}', '${outletId}', 2, 'Table 9', 180, 'admin-flow-second-order') returning id) select id from o`);
  sql(`insert into public.order_items (order_id, position, account_id, name, unit_price, quantity) values ('${secondId}', 1, '${accountId}', 'Filter Coffee', 60, 3)`);
  await expect(alert).toContainText("New order #2 · Table 9", { timeout: 20_000 });
  await expect(alert).toContainText(sql(`select name from public.accounts where id = '${accountId}'`));
  await expect(alert).toContainText("3× Filter Coffee");
  await expect(page).toHaveTitle(/^\(1\) /);
  await fits("New-order alert on the customer list");
  await page.screenshot({ path: "test-results/admin-order-alert-customers.png" });
  await alert.getByRole("link", { name: "Open orders" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/${accountId}/orders/$`));
  await expect(page.locator(".admin-order").filter({ hasText: "#2 · Table 9" })).toBeVisible();
  sql(`delete from public.orders where id = '${secondId}'`);

  // ---- Before the restaurant accepts, the guest can change the order -------------------
  await guestPage.bringToFront();
  await guestPage.getByRole("button", { name: "Change order" }).click();
  await expect(guestPage).toHaveURL(new RegExp(`/${SLUG}/menu/$`));
  await expect(guestPage.locator(".order-editing")).toContainText("Changing order 1");
  await expect(guestPage.locator(".order-bar")).toContainText("3 items · ₹620");
  await fits("Changing an order");
  await guestPage.screenshot({ path: "test-results/guest-changing-order.png" });
  await vegCard.getByRole("button", { name: "One less Veg Biryani" }).click();
  await expect(guestPage.locator(".order-bar")).toContainText("2 items · ₹470");
  await guestPage.locator(".order-bar").click();
  const changeSheet = guestPage.getByRole("dialog", { name: "Change order 1" });
  await expect(changeSheet.getByLabel(/Your name/)).toHaveValue("Asha");
  await expect(changeSheet.getByLabel(/Anything the kitchen/)).toHaveValue("Less spicy please");
  await changeSheet.getByLabel(/Anything the kitchen/).fill("No onion");
  await changeSheet.getByRole("button", { name: /Update order · ₹470/ }).click();
  await expect(guestPage).toHaveURL(new RegExp(`${statusPath}$`));
  await expect(guestPage.locator(".order-items")).toContainText("1 × Veg Biryani");
  await expect(guestPage.locator(".order-items")).toContainText("₹470");
  await expect(guestPage.getByText(/You changed this order at/)).toBeVisible();
  await expect(guestPage.locator("dialog[open]")).toHaveCount(0);
  assert.equal(sql(`select total || '|' || note || '|' || status || '|' || guest_changes || '|' || reference from public.orders where account_id = '${accountId}' and number = 1`), `470.00|No onion|new|1|${reference}`);
  if (server) {
    await expect.poll(() => received(phones.staff).length, { timeout: 15_000 }).toBe(2);
    const changed = readPush(received(phones.staff)[1]);
    assert.equal(changed.title, "Order changed #1 · Table 7");
    assert.equal(changed.body, `Admin Test Bistro: 1× Veg Biryani, 1× Chicken Biryani (Full) · ${reference}`);
    assert.equal(changed.tag, readPush(received(phones.staff)[0]).tag, "the change replaces the first notification");
  }
  // The admin hears of the change, and the card says so.
  await page.bringToFront();
  await expect(alert).toContainText("Order changed #1 · Table 7", { timeout: 20_000 });
  await expect(alert).toContainText("1× Veg Biryani, 1× Chicken Biryani (Full)");
  const changedCard = page.locator(".admin-order").filter({ hasText: "#1 · Table 7" });
  await expect(changedCard).toContainText("Changed by guest at");
  await expect(changedCard).toContainText(`Ref ${reference}`);
  await alert.getByRole("button", { name: "Dismiss" }).click();

  // On another phone without the table's code, the order's link still allows a change, and
  // the guest can stop changing without sending anything.
  const staleContext = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: base });
  const stale = await staleContext.newPage();
  await stale.goto(statusPath);
  await stale.getByRole("button", { name: "Change order" }).click();
  await expect(stale.locator(".order-editing")).toContainText("Changing order 1");
  await expect(stale.locator(".order-bar")).toContainText("2 items · ₹470");
  await expect(stale.locator(".order-add-button").first()).toBeVisible();
  await expect(stale.getByText("To order, scan the QR code on your table.")).toHaveCount(0);
  await stale.getByRole("link", { name: "Stop changing" }).click();
  await expect(stale).toHaveURL(new RegExp(`${statusPath}$`));
  await expect(stale.locator(".order-items")).toContainText("1 × Veg Biryani");
  // Back on the menu with nothing being changed, it asks for the table's code again.
  await stale.goto(`/${SLUG}/menu/`);
  await expect(stale.getByText("To order, scan the QR code on your table.")).toBeVisible();
  await expect(stale.locator(".order-editing")).toHaveCount(0);
  // This tab then starts another change and leaves it open (checked again below, once accepted).
  await stale.goto(statusPath);
  await stale.getByRole("button", { name: "Change order" }).click();
  await expect(stale.locator(".order-editing")).toContainText("Changing order 1");
  // This page keeps showing Cancel while the restaurant accepts (its checks are held back),
  // so the server's refusal is what the guest sees.
  await stale.goto(statusPath);
  await stale.evaluate(() => Object.defineProperty(document, "visibilityState", { get: () => "hidden" }));
  await expect(stale.getByRole("button", { name: "Cancel order" })).toBeVisible();

  // The owner's Orders screen shows it; accepting and serving update the guest's page.
  await page.goto(`/admin/${accountId}/orders/`);
  const card = page.locator(".admin-order").filter({ hasText: "#1 · Table 7" });
  await expect(card).toContainText("1 × Veg Biryani");
  await expect(card).toContainText("Note: No onion");
  await expect(card).toContainText("₹470");
  await fits("Orders");
  await expect(card).toBeVisible();
  await page.screenshot({ path: "test-results/admin-orders-phone.png" });
  await card.getByRole("button", { name: "Accept" }).click();
  await expect(page.locator("#orders-preparing").locator("..").locator(".admin-order")).toContainText("#1 · Table 7");
  await expect(guestPage.getByRole("status")).toContainText("Being prepared", { timeout: 15000 });
  // Once accepted the guest can no longer change or cancel it, on screen or by the server.
  await expect(guestPage.getByRole("button", { name: "Cancel order" })).toHaveCount(0);
  await expect(guestPage.getByRole("button", { name: "Change order" })).toHaveCount(0);
  await stale.getByRole("button", { name: "Cancel order" }).click();
  await stale.getByRole("button", { name: "Yes, cancel order" }).click();
  await expect(stale.locator(".order-actions").getByRole("alert")).toContainText("The restaurant has already accepted this order. Please ask the staff to cancel it.");
  await expect(stale.getByRole("button", { name: "Cancel order" })).toHaveCount(0);
  await expect(stale.getByRole("status")).toContainText("Being prepared");
  assert.equal(sql(`select status from public.orders where account_id = '${accountId}' and number = 1`), "accepted");
  // The change left open on the menu ends by itself now the order is accepted.
  await stale.goto(`/${SLUG}/menu/`);
  await expect(stale.getByText("Order 1 can't be changed any more.")).toBeVisible();
  await expect(stale.locator(".order-editing")).toHaveCount(0);
  await expect(stale.locator(".order-bar")).toHaveCount(0);
  await stale.reload();
  await expect(stale.getByText("To order, scan the QR code on your table.")).toBeVisible();
  await staleContext.close();
  // On a phone one column shows at a time: the accepted order waits under Preparing.
  await expect(page.getByText("No new orders.")).toBeVisible();
  await expect(page.locator(".admin-order").filter({ hasText: "#1 · Table 7" })).toBeHidden();
  await page.getByRole("button", { name: /^Preparing 1/ }).click();
  await expect(page.getByRole("button", { name: /^Preparing 1/ })).toHaveAttribute("aria-pressed", "true");
  await page.locator(".admin-order").filter({ hasText: "#1 · Table 7" }).getByRole("button", { name: "Served" }).click();
  await page.getByRole("button", { name: /^Done 1/ }).click();
  await expect(page.locator(".admin-order").filter({ hasText: "#1 · Table 7" })).toContainText("Served");
  await expect(guestPage.getByRole("status")).toContainText("Served", { timeout: 15000 });
  // Back on the menu, the guest finds the order again.
  await guestPage.getByRole("link", { name: "Back to the menu" }).click();
  await expect(guestPage.locator(".order-bar-recent")).toContainText("Your order 1");
  await guestPage.close();

  // ---- The guest cancels an order the restaurant hasn't accepted ----------------------
  const third = sql(`with o as (insert into public.orders (account_id, outlet_id, number, table_label, total, client_hash) values ('${accountId}', '${outletId}', 3, 'Table 9', 120, 'admin-flow-third-order') returning id, status_token) select id || ' ' || status_token from o`).split(" ");
  sql(`insert into public.order_items (order_id, position, account_id, name, unit_price, quantity) values ('${third[0]}', 1, '${accountId}', 'Filter Coffee', 60, 2)`);
  guestPage = await guest(`/order/${third[1]}/`);
  await guestPage.getByRole("button", { name: "Cancel order" }).click();
  await expect(guestPage.getByText("Cancel order 3?")).toBeVisible();
  await fits("Confirm cancelling");
  await guestPage.getByRole("button", { name: "Keep my order" }).click();
  await expect(guestPage.getByText("Cancel order 3?")).toHaveCount(0);
  assert.equal(sql(`select status from public.orders where id = '${third[0]}'`), "new");
  await guestPage.getByRole("button", { name: "Cancel order" }).click();
  await guestPage.getByRole("button", { name: "Yes, cancel order" }).click();
  await expect(guestPage.getByRole("status")).toContainText("You cancelled this order.");
  await expect(guestPage.getByRole("button", { name: "Cancel order" })).toHaveCount(0);
  await expect(guestPage.locator(".order-steps")).toHaveCount(0);
  await expect(guestPage.getByText(/Pay at the counter/)).toHaveCount(0);
  await guestPage.screenshot({ path: "test-results/guest-order-cancelled.png" });
  assert.equal(sql(`select status || '|' || cancelled_by from public.orders where id = '${third[0]}'`), "cancelled|guest");
  if (server) {
    await expect.poll(() => received(phones.owner).map(readPush).some(m => m.title === "Order cancelled by guest #3 · Table 9"), { timeout: 15_000 }).toBe(true);
    assert.match(received(phones.owner).map(readPush).find(m => m.title.startsWith("Order cancelled")).body, /^Admin Test Bistro: Was: 2× Filter Coffee · GR-[A-Z2-9]{6}$/);
  }
  await guestPage.close();
  await page.goto(`/admin/${accountId}/orders/`);
  await page.getByRole("button", { name: /^Done 2/ }).click();
  const cancelledCard = page.locator(".admin-order").filter({ hasText: "#3 · Table 9" });
  await expect(cancelledCard).toContainText("Cancelled by guest");
  // Restoring an order the guest cancelled asks first.
  page.once("dialog", d => { assert.match(d.message(), /The guest cancelled order #3/); d.dismiss(); });
  await cancelledCard.getByRole("button", { name: "Restore" }).click();
  assert.equal(sql(`select status from public.orders where id = '${third[0]}'`), "cancelled");
  sql(`delete from public.orders where id = '${third[0]}'`);

  // ---- Offers: a welcome offer for a mobile number, staff confirm it; a coupon code ---------
  await page.goto(`/admin/${accountId}/offers/`);
  await expect(page.getByRole("heading", { name: "Offers" })).toBeVisible();
  const welcomeForm = page.locator("form").filter({ has: page.getByRole("button", { name: "Start welcome offer" }) });
  await welcomeForm.getByLabel(/^Discount/).fill("10");
  await welcomeForm.getByLabel(/^Maximum discount/).fill("50");
  await welcomeForm.getByLabel(/^Minimum order/).fill("100");
  await welcomeForm.getByRole("button", { name: "Start welcome offer" }).click();
  await expect(page.getByText("Welcome offer saved.")).toBeVisible();
  const couponForm = page.locator("form").filter({ has: page.getByRole("button", { name: "Add coupon" }) });
  await couponForm.getByLabel(/^Code/).fill("fest25");
  await couponForm.getByLabel(/^Name/).fill("Festival week");
  await couponForm.getByLabel(/^Discount/).fill("25");
  await couponForm.getByLabel(/^Last day/).fill("2026-12-04");
  await couponForm.getByLabel(/^First day/).fill("2026-12-10");
  await couponForm.getByRole("button", { name: "Add coupon" }).click();
  await expect(couponForm.locator(".admin-message.is-error")).toContainText("on or after the first day");
  await couponForm.getByLabel(/^First day/).fill("");
  await couponForm.getByLabel(/^Last day/).fill("");
  await couponForm.getByRole("button", { name: "Add coupon" }).click();
  await expect(page.getByText("Coupon FEST25 added.")).toBeVisible();
  await expect(page.locator(".admin-offer").filter({ hasText: "FEST25" })).toContainText("25% off");
  await couponForm.getByLabel(/^Code/).fill("FEST25");
  await couponForm.getByLabel(/^Name/).fill("Again");
  await couponForm.getByLabel(/^Discount/).fill("5");
  await couponForm.getByRole("button", { name: "Add coupon" }).click();
  await expect(couponForm.locator(".admin-message.is-error")).toContainText("already in use");
  await fits("Offers");
  await page.screenshot({ path: "test-results/admin-offers-phone.png", fullPage: true });

  // Another guest, on their own phone.
  const offerGuest = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: base });
  // The guest sees the offer, gives a number (and separately joins the offers list).
  guestPage = await offerGuest.newPage(); await guestPage.goto(`/${SLUG}/menu/?t=${code}`);
  const offerVeg = guestPage.locator(".restaurant-dish").filter({ hasText: "Veg Biryani" });
  await offerVeg.getByRole("button", { name: "Add Veg Biryani" }).click();
  await offerVeg.getByRole("button", { name: "One more Veg Biryani" }).click();
  await guestPage.locator(".order-bar").click();
  const offerSheet = guestPage.getByRole("dialog", { name: "Your order" });
  await expect(offerSheet.locator(".order-offer-banner")).toContainText("Welcome offer: 10% off (up to ₹50) on orders of ₹100 or more");
  await expect(offerSheet.getByRole("button", { name: /Place order · ₹300/ })).toBeVisible();
  await offerSheet.getByLabel(/^Mobile number/).fill("91234 56780");
  await expect(offerSheet.locator(".order-discount")).toContainText("− ₹30");
  await expect(offerSheet.locator(".order-discount")).toContainText("Staff confirm your number when you pay");
  await offerSheet.getByRole("checkbox").check();
  await fits("Order sheet with an offer");
  await guestPage.screenshot({ path: "test-results/guest-order-offer.png", fullPage: true });
  await offerSheet.getByRole("button", { name: /Place order · ₹270/ }).click();
  await expect(guestPage).toHaveURL(/\/order\/[0-9a-f-]{36}\/$/);
  await expect(guestPage.locator(".order-items-discount")).toContainText("Welcome offer");
  await expect(guestPage.locator(".order-items-discount")).toContainText("Staff confirm your number (•••• 6780) when you pay");
  await expect(guestPage.locator(".order-items")).toContainText("₹270");
  const welcomeOrder = sql(`select id || '|' || number || '|' || subtotal || '|' || total || '|' || discount_status from public.orders where account_id = '${accountId}' and guest_phone = '+919123456780'`).split("|");
  assert.deepEqual(welcomeOrder.slice(2), ["300.00", "270.00", "pending"]);
  assert.equal(sql(`select count(*) from public.guest_contacts where account_id = '${accountId}' and phone = '+919123456780' and first_order_id = '${welcomeOrder[0]}'`), "1", "joined the offers list from the order");
  // Staff check the number when the guest pays.
  await page.goto(`/admin/${accountId}/orders/`);
  const offerCard = page.locator(".admin-order").filter({ hasText: `#${welcomeOrder[1]} · Table 7` });
  await expect(offerCard.locator(".admin-order-discount")).toContainText("Welcome offer −₹30 · check the number: +91 91234 56780");
  await expect(offerCard).toContainText("₹270");
  await offerCard.getByRole("button", { name: "Number checked" }).click();
  await expect(offerCard.locator(".admin-order-discount")).toContainText("confirmed");
  await expect(guestPage.locator(".order-items-discount")).toContainText("Applied", { timeout: 15_000 });
  await offerCard.getByRole("button", { name: "Remove discount" }).click();
  await expect(offerCard).toContainText("₹300");
  assert.equal(sql(`select total || '|' || discount_status from public.orders where id = '${welcomeOrder[0]}'`), "300.00|removed");
  await offerCard.getByRole("button", { name: "Apply again" }).click();
  await expect(offerCard.locator(".admin-order-discount")).toContainText("confirmed");
  await guestPage.close();
  // Another guest confirms their number with a code by text: the discount applies at once.
  const textGuest = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: base });
  const textPage = await textGuest.newPage();
  await textPage.goto(`/${SLUG}/menu/?t=${code}`);
  await textPage.locator(".restaurant-dish").filter({ hasText: "Veg Biryani" }).getByRole("button", { name: "Add Veg Biryani" }).click();
  await textPage.locator(".order-bar").click();
  const textSheet = textPage.getByRole("dialog", { name: "Your order" });
  await textSheet.getByLabel(/^Mobile number/).fill("91234 56781");
  await textSheet.getByRole("button", { name: "Confirm by text message" }).click();
  await expect(textSheet.getByLabel(/^Code from the text message/)).toBeVisible();
  const sms = await expect.poll(() => lastSms("+919123456781")).toMatch(/^\d{6} is your code to confirm your number at /).then(() => lastSms("+919123456781"));
  const smsCode = sms.slice(0, 6);
  await textSheet.getByLabel(/^Code from the text message/).fill(smsCode === "000000" ? "111111" : "000000");
  await textSheet.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(textSheet.getByRole("alert")).toContainText("That code isn't right.");
  await textSheet.getByLabel(/^Code from the text message/).fill(smsCode);
  await textSheet.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(textSheet.locator(".order-phone-checked")).toContainText("Number confirmed.");
  await expect(textSheet.locator(".order-discount")).toContainText("Number confirmed by text");
  await textPage.screenshot({ path: "test-results/guest-phone-code.png" });
  await textSheet.getByRole("button", { name: /Place order/ }).click();
  await expect(textPage.locator(".order-items-discount")).toContainText("Applied: number confirmed by text");
  const textOrder = sql(`select id || '|' || number || '|' || discount_status || '|' || (phone_verified_at is not null) from public.orders where account_id = '${accountId}' and guest_phone = '+919123456781'`).split("|");
  assert.deepEqual(textOrder.slice(2), ["applied", "true"]);
  await textGuest.close();
  await page.goto(`/admin/${accountId}/orders/`);
  await expect(page.locator(".admin-order").filter({ hasText: `#${textOrder[1]} · Table 7` }).locator(".admin-order-discount")).toContainText("number confirmed by text");
  await expect(page.locator(".admin-order").filter({ hasText: `#${textOrder[1]} · Table 7` }).getByRole("button", { name: "Number checked" })).toHaveCount(0);

  // The same number again: no second welcome offer, and the order says why. A coupon instead.
  guestPage = await offerGuest.newPage(); await guestPage.goto(`/${SLUG}/menu/?t=${code}`);
  await guestPage.locator(".restaurant-dish").filter({ hasText: "Veg Biryani" }).getByRole("button", { name: "Add Veg Biryani" }).click();
  await guestPage.locator(".order-bar").click();
  const couponSheet = guestPage.getByRole("dialog", { name: "Your order" });
  await couponSheet.getByRole("button", { name: "Have a coupon code?" }).click();
  await couponSheet.getByLabel(/^Coupon code/).fill("nope");
  await couponSheet.getByRole("button", { name: "Apply" }).click();
  await expect(couponSheet.getByRole("alert")).toContainText("This coupon code isn't valid.");
  await couponSheet.getByLabel(/^Coupon code/).fill("fest25");
  await couponSheet.getByRole("button", { name: "Apply" }).click();
  await expect(couponSheet.locator(".order-coupon-applied")).toContainText("FEST25 · Festival week: 25% off");
  await expect(couponSheet.locator(".order-discount")).toContainText("− ₹37.50");
  await couponSheet.getByLabel(/^Mobile number/).fill("9123456780");
  await expect(couponSheet.locator(".order-discount")).toContainText("Festival week (FEST25)", { useInnerText: true });
  await couponSheet.getByRole("button", { name: /Place order · ₹112.50/ }).click();
  await expect(guestPage.locator(".order-items-discount")).toContainText("Festival week (FEST25)");
  await expect(guestPage.locator(".order-items-discount")).toContainText("Applied");
  assert.equal(sql(`select total || '|' || discount_status || '|' || coupon_code from public.orders where account_id = '${accountId}' and coupon_code = 'FEST25'`), "112.50|applied|FEST25");
  await guestPage.close();
  // Marketing: the guest list shows what each guest has ordered, by group, and exports it.
  await page.goto(`/admin/${accountId}/guests/`);
  const listed = page.locator(".admin-card").filter({ hasText: "+919123456780" });
  await expect(listed.locator(".admin-guest-stats")).toContainText("2 orders");
  await expect(listed.locator(".admin-guest-stats")).toContainText("₹382.50 spent");
  await expect(listed.locator(".admin-guest-stats")).toContainText("favourite: Veg Biryani");
  await expect(listed).toContainText("Joined from an order");
  await page.getByRole("link", { name: "Regulars" }).click();
  await expect(page).toHaveURL(/\?show=regulars$/);
  await expect(page.getByText("No guests in this group yet.")).toBeVisible();
  await page.getByRole("link", { name: "New this month" }).click();
  await expect(listed).toBeVisible();
  const groupCsv = await page.request.get(`/admin/${accountId}/guests/export/?show=new`);
  const groupText = await groupCsv.text();
  assert.match(groupText, /Orders,Spent,Last order,Favourite dish,Joined from/);
  assert.match(groupText, /'\+919123456780,Yes,2,382\.50,\d{4}-\d{2}-\d{2},Veg Biryani,Order/);
  assert.match(groupCsv.headers()["content-disposition"], /filename="guests-new-this-month-/);
  await fits("Guest list with orders");
  await page.screenshot({ path: "test-results/admin-guests-phone.png", fullPage: true });
  // How each offer did.
  await page.goto(`/admin/${accountId}/offers/`);
  await expect(page.locator(".admin-offer-result").first()).toContainText("Used 2 times · ₹45 discount · ₹405 in orders"); // with the order confirmed by text
  await expect(page.locator(".admin-offer").filter({ hasText: "FEST25" })).toContainText("Used 1 time · ₹37.50 discount · ₹112.50 in orders");
  await offerGuest.close();
  sql(`delete from public.orders where account_id = '${accountId}' and guest_phone_hash is not null`);
  sql(`delete from public.guest_contacts where account_id = '${accountId}' and phone = '+919123456780'`);
  await page.goto(`/admin/${accountId}/orders/`);

  // ---- Unknown addresses answer 404 before the page starts; real ones still open -----------
  for (const [path, status] of [[`/${SLUG}/`, 200], [`/${SLUG}/menu/`, 200], ["/no-such-venue-xyz/", 404], [`/${SLUG}/no-such-menu/`, 404],
    [`/${SLUG}/menu/extra/`, 404], ["/order/not-a-link/", 404], ["/optout/not-a-link/", 404], ["/", 200], ["/demo/", 200]]) {
    assert.equal((await page.request.get(path, { maxRedirects: 0 })).status(), status, `${path} answers ${status}`);
  }
  const missing = await page.request.get("/no-such-venue-xyz/");
  assert.match(await missing.text(), /This page could not be found/);

  // ---- Tables: one code per table, printed cards, the live board, bills, moving and settling -
  await page.goto(`/admin/${accountId}/qr/`);
  const tableForm = page.locator("form").filter({ has: page.getByRole("button", { name: "Create table codes" }) });
  await tableForm.getByLabel(/^To/).fill("3");
  await tableForm.getByLabel(/^Seats at each table/).fill("4");
  await tableForm.getByRole("button", { name: "Create table codes" }).click();
  await expect(tableForm.locator(".admin-message")).toContainText("Created 3 table codes (Table 1 to Table 3).");
  assert.equal(sql(`select string_agg(seats::text, ',' order by label) from public.qr_links where account_id = '${accountId}' and label like 'Table _' and is_table`), "4,4,4");
  await tableForm.getByRole("button", { name: "Create table codes" }).click();
  await expect(tableForm.locator(".admin-message.is-error")).toContainText("All of these already exist: Table 1, Table 2, Table 3.");
  await tableForm.getByLabel(/^From/).fill("2");
  await tableForm.getByLabel(/^To/).fill("4");
  await tableForm.getByRole("button", { name: "Create table codes" }).click();
  await expect(tableForm.locator(".admin-message")).toContainText("Created 1 table code (Table 4). Already there: Table 2, Table 3.");
  // The same seats for every table of the venue.
  const seatsForm = page.locator("form").filter({ has: page.getByRole("button", { name: "Set seats" }) });
  await seatsForm.getByLabel(/^Seats/).fill("2");
  await seatsForm.getByRole("button", { name: "Set seats" }).click();
  await expect(seatsForm.locator(".admin-message")).toContainText(/tables at .+ now have 2 seats\./);
  assert.equal(sql(`select count(*) from public.qr_links where account_id = '${accountId}' and is_table and seats is distinct from 2`), "0");
  // More than 50 is stopped by the field itself (and by the server and the database).
  await seatsForm.getByLabel(/^Seats/).fill("51");
  assert.equal(await seatsForm.getByLabel(/^Seats/).evaluate(i => i.validity.rangeOverflow), true);
  await expect(page.locator(".admin-list li").filter({ hasText: "Table 3" }).first()).toContainText("2 seats ·");
  await fits("QR codes with table codes");
  await page.getByRole("link", { name: "Print table cards" }).click();
  await expect(page.locator(".admin-table-card")).toHaveCount(4);
  await expect(page.locator(".admin-table-card").first()).toBeVisible();
  await expect(page.locator(".admin-table-card").first()).toContainText("Table 1");
  await expect(page.locator(".admin-table-card").first()).toContainText("Scan to see the menu and order");
  await expect(page.locator(".admin-table-card svg")).toHaveCount(4);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".admin-tabbar")).toBeHidden();
  await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
  await page.screenshot({ path: "test-results/admin-table-cards-print.png", fullPage: true });
  await page.emulateMedia({ media: "screen" });
  // A party of two orders at Table 2; the board shows it with its guests.
  const table2 = sql(`select code from public.qr_links where account_id = '${accountId}' and label = 'Table 2'`);
  const tableGuest = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: base });
  const tablePage = await tableGuest.newPage();
  await tablePage.goto(`/${SLUG}/menu/?t=${table2}`);
  await tablePage.locator(".restaurant-dish").filter({ hasText: "Veg Biryani" }).getByRole("button", { name: "Add Veg Biryani" }).click();
  await tablePage.locator(".order-bar").click();
  const tableSheet = tablePage.getByRole("dialog", { name: "Your order" });
  const howMany = tableSheet.getByRole("group", { name: /How many of you\?/ });
  await expect(howMany).toBeVisible();
  await howMany.getByRole("button", { name: "2", exact: true }).click();
  await expect(howMany.getByRole("button", { name: "2", exact: true })).toHaveAttribute("aria-pressed", "true");
  await tableSheet.getByLabel(/Your name/).fill("Meera Nair");
  await tablePage.screenshot({ path: "test-results/guest-how-many.png" });
  await tableSheet.getByRole("button", { name: /Place order · ₹150/ }).click();
  await expect(tablePage.getByText("Table 2")).toBeVisible();
  const tableOrder = sql(`select id || '|' || number || '|' || party_id from public.orders where account_id = '${accountId}' and table_label = 'Table 2'`).split("|");
  assert.equal(sql(`select guest_count || '|' || (closed_at is null) from public.table_parties where id = '${tableOrder[2]}'`), "2|true");
  await page.goto(`/admin/${accountId}/tables/`);
  const tile = label => page.locator(".admin-table-tile").filter({ has: page.getByRole("heading", { name: label, exact: true }) });
  await expect(tile("Table 1")).toContainText("Free");
  await expect(tile("Table 1")).toContainText("2 seats");
  await expect(tile("Table 2")).toContainText("New order");
  await expect(tile("Table 2")).toContainText("₹150 · 1 order");
  await expect(tile("Table 2")).toContainText("2 guests · 2 seats");
  await fits("Table board");
  await page.screenshot({ path: "test-results/admin-tables-phone.png", fullPage: true });
  // Not settled while the kitchen hasn't seen the order.
  await tile("Table 2").getByText("Orders and bill").click();
  page.once("dialog", d => d.accept());
  await tile("Table 2").getByRole("button", { name: /Bill settled/ }).click();
  await expect(tile("Table 2").locator(".admin-message.is-error")).toContainText(`Order #${tableOrder[1]} is still new. Accept or cancel it first.`);
  // The guests were really at Table 3: staff move the order; the card shows how many they are.
  await page.goto(`/admin/${accountId}/orders/`);
  const moving = page.locator(".admin-order").filter({ hasText: `#${tableOrder[1]} · Table 2` });
  await expect(moving.locator(".admin-order-meta")).toContainText("Meera Nair · 2 guests");
  await moving.getByText("Move to another table").click();
  await moving.getByRole("combobox").selectOption({ label: "Table 3" });
  await moving.getByRole("button", { name: "Move" }).click();
  const moved = page.locator(".admin-order").filter({ hasText: `#${tableOrder[1]} · Table 3` });
  await expect(moved).toContainText("Moved from Table 2");
  await expect(tablePage.getByText("Table 3")).toBeVisible({ timeout: 15_000 });
  await moved.getByRole("button", { name: "Accept" }).click();
  await expect(page.locator(".admin-order").filter({ hasText: `#${tableOrder[1]} · Table 3` }).first()).toBeAttached();
  await expect.poll(() => sql(`select status from public.orders where id = '${tableOrder[0]}'`)).toBe("accepted");
  // A friend joins Meera's bill from their own phone, with the invite on her order page.
  const table3 = sql(`select code from public.qr_links where account_id = '${accountId}' and label = 'Table 3'`);
  await tablePage.reload();
  await tablePage.getByText("Friends ordering from their own phones?").click();
  const inviteUrl = new URL(await tablePage.locator(".order-invite input").inputValue());
  assert.equal(inviteUrl.pathname, `/q/${table3}/`);
  assert.match(inviteUrl.search, /^\?party=[0-9a-f-]{36}$/);
  await expect(tablePage.getByRole("img", { name: "Code for friends to join this bill" })).toBeVisible();
  await tablePage.screenshot({ path: "test-results/guest-bill-invite.png", fullPage: true });
  const friend = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: base });
  const friendPage = await friend.newPage();
  await friendPage.goto(inviteUrl.pathname + inviteUrl.search);
  // This code opens the venue's list of menus; the menu chosen keeps the table and the invite.
  const menuLink = friendPage.locator(`a[href^="/${SLUG}/menu/"]`);
  await expect(menuLink).toHaveAttribute("href", `/${SLUG}/menu/?t=${table3}&party=${inviteUrl.searchParams.get("party")}`);
  await menuLink.click();
  await expect(friendPage.locator(".order-hint-party")).toContainText("You're ordering on Meera's bill at Table 3.");
  assert.doesNotMatch(friendPage.url(), /party=/);
  await friendPage.screenshot({ path: "test-results/guest-joined-bill.png" });
  await friendPage.locator(".restaurant-dish").filter({ hasText: "Veg Biryani" }).getByRole("button", { name: "Add Veg Biryani" }).click();
  await friendPage.locator(".order-bar").click();
  const friendSheet = friendPage.getByRole("dialog", { name: "Your order" });
  await expect(friendSheet).toContainText("Added to Meera's bill.");
  await expect(friendSheet.getByRole("group", { name: /How many of you\?/ })).toHaveCount(0);
  await friendSheet.getByRole("button", { name: /Place order · ₹150/ }).click();
  await expect(friendPage.locator(".order-bill-total")).toContainText("Your table's bill so far");
  await expect(friendPage.locator(".order-bill-total")).toContainText("2 orders · 2 guests");
  await expect(friendPage.locator(".order-bill-total")).toContainText("₹300");
  const friendOrder = sql(`select id || '|' || number || '|' || party_id from public.orders where account_id = '${accountId}' and table_label = 'Table 3' and id <> '${tableOrder[0]}'`).split("|");
  assert.equal(friendOrder[2], tableOrder[2]);
  await friend.close();
  // Another party shares Table 3 on their own bill.
  const sharing = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: base });
  const sharingPage = await sharing.newPage();
  await sharingPage.goto(`/${SLUG}/menu/?t=${table3}`);
  await expect(sharingPage.locator(".order-hint-party")).toHaveCount(0);
  await sharingPage.locator(".restaurant-dish").filter({ hasText: "Veg Biryani" }).getByRole("button", { name: "Add Veg Biryani" }).click();
  await sharingPage.locator(".order-bar").click();
  const sharingSheet = sharingPage.getByRole("dialog", { name: "Your order" });
  await sharingSheet.getByRole("group", { name: /How many of you\?/ }).getByRole("button", { name: "1", exact: true }).click();
  await sharingSheet.getByRole("button", { name: /Place order · ₹150/ }).click();
  await expect(sharingPage.getByText("Table 3")).toBeVisible();
  await expect(sharingPage.locator(".order-bill-total")).toHaveCount(0);
  await sharing.close();
  const secondOrder = sql(`select id || '|' || number || '|' || party_id from public.orders where account_id = '${accountId}' and table_label = 'Table 3' and party_id <> '${tableOrder[2]}'`).split("|");
  sql(`update public.orders set status = 'accepted' where id in ('${friendOrder[0]}', '${secondOrder[0]}')`);
  // The board: two bills at Table 3, three guests at a table for two.
  await page.goto(`/admin/${accountId}/tables/`);
  await expect(tile("Table 2")).toContainText("Free");
  await expect(tile("Table 3")).toContainText("Eating");
  await expect(tile("Table 3")).toContainText("₹450 · 2 bills · 3 orders");
  await expect(tile("Table 3").locator(".admin-table-warn")).toContainText("3 guests · 2 seats: more guests than seats");
  await tile("Table 3").getByText("Bills and orders").click();
  const meeraBill = tile("Table 3").getByRole("region", { name: "Meera's bill" });
  const bill2 = tile("Table 3").getByRole("region", { name: `Bill #${secondOrder[1]}` });
  await expect(meeraBill).toContainText("₹300 · 2 guests");
  await expect(meeraBill.locator(".admin-table-orders li")).toHaveCount(2);
  await expect(bill2).toContainText("₹150 · 1 guest");
  await expect(bill2.locator(".admin-table-orders")).toContainText("1× Veg Biryani");
  await expect(meeraBill.getByRole("button", { name: "Bill settled · ₹300" })).toBeVisible();
  await expect(tile("Table 3").getByRole("button", { name: "Settle whole table · ₹450" })).toBeVisible();
  // Staff correct the guests on the second bill.
  await bill2.getByLabel(`Guests on Bill #${secondOrder[1]}`).fill("3");
  await bill2.getByRole("button", { name: "Save" }).click();
  await expect(bill2.locator(".admin-table-guests .admin-message")).toContainText("3 guests on this bill.");
  await expect(tile("Table 3").locator(".admin-table-warn")).toContainText("5 guests · 2 seats");
  assert.equal(sql(`select guest_count from public.table_parties where id = '${secondOrder[2]}'`), "3");
  await bill2.getByLabel(`Guests on Bill #${secondOrder[1]}`).fill("0");
  assert.equal(await bill2.getByLabel(`Guests on Bill #${secondOrder[1]}`).evaluate(i => i.validity.rangeUnderflow), true);
  await bill2.getByLabel(`Guests on Bill #${secondOrder[1]}`).fill("3");
  await expect(tile("Table 3")).toContainText("₹50 each");
  // Meera pays for her own order only; her friend's stays on the bill.
  await meeraBill.getByRole("checkbox", { name: new RegExp(`Order #${friendOrder[1]},`) }).uncheck();
  await meeraBill.getByRole("checkbox", { name: new RegExp(`Order #${tableOrder[1]},`) }).uncheck();
  await expect(meeraBill.getByRole("button", { name: "Tick the orders being paid" })).toBeVisible();
  await meeraBill.getByRole("checkbox", { name: new RegExp(`Order #${tableOrder[1]},`) }).check();
  await expect(bill2.getByRole("button", { name: "Bill settled · ₹150" })).toBeVisible();
  await fits("Table board with two bills open");
  await tile("Table 3").screenshot({ path: "test-results/admin-table-split.png" });
  page.once("dialog", d => { assert.match(d.message(), /Mark the ticked orders on Meera's bill at Table 3 as paid\?/); d.accept(); });
  await meeraBill.getByRole("button", { name: "Settle 1 of 2 · ₹150" }).click();
  await expect(meeraBill.locator("form:not(.admin-table-guests) .admin-message")).toContainText("Bill settled: 1 order, ₹150.");
  await expect(tile("Table 3")).toContainText("₹300 · 2 bills · 2 orders");
  assert.equal(sql(`select (closed_at is null)::text from public.table_parties where id = '${tableOrder[2]}'`), "true");
  // Then the rest of the table pays together.
  page.once("dialog", d => { assert.match(d.message(), /Mark every bill at Table 3 as paid \(₹300\)\?/); d.accept(); });
  await tile("Table 3").getByRole("button", { name: "Settle whole table · ₹300" }).click();
  await expect(tile("Table 3")).toContainText("Free");
  await expect(tile("Table 3")).toContainText("Bill settled ₹300 · 0 min ago");
  await expect(tile("Table 1")).toContainText("Ready for guests");
  assert.equal(sql(`select count(*) from public.table_parties where id in ('${tableOrder[2]}', '${secondOrder[2]}') and closed_at is not null`), "2");
  assert.equal(sql(`select status || '|' || (settled_at is not null) from public.orders where id = '${tableOrder[0]}'`), "served|true");
  await expect(tablePage.getByRole("status")).toContainText("Served", { timeout: 15_000 });
  await expect(tablePage.getByText("Friends ordering from their own phones?")).toHaveCount(0);
  // Back at the table later, the paid bill is forgotten: a new bill, and the question again.
  await tablePage.goto(`/${SLUG}/menu/?t=${table2}`);
  await tablePage.locator(".restaurant-dish").filter({ hasText: "Veg Biryani" }).getByRole("button", { name: "Add Veg Biryani" }).click();
  await tablePage.locator(".order-bar").click();
  await expect(tablePage.getByRole("dialog", { name: "Your order" }).getByRole("group", { name: /How many of you\?/ })).toBeVisible();
  await tableGuest.close();
  // History: sales, bills and guests by table, and one table's orders.
  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByRole("link", { name: "Last 30 days" })).toHaveAttribute("aria-current", "true");
  const row3 = page.locator(".admin-table-report tr").filter({ hasText: "Table 3" });
  await expect(row3.locator("td")).toHaveText(["3", "₹450", "₹150", "2", "5", "₹90", /\d/]);
  await fits("Table history");
  await row3.getByRole("link", { name: "Table 3" }).click();
  await expect(page.getByRole("heading", { name: /Table 3: 3 orders, ₹450 in the last 30 days/ })).toBeVisible();
  await expect(page.getByText("2 bills · 5 guests · ₹90 per guest")).toBeVisible();
  await expect(page.locator(".admin-table-orders")).toContainText(`#${tableOrder[1]}`);
  await expect(page.locator(".admin-table-orders")).toContainText("settled · moved from Table 2");
  // Joining tables for a big group: one tile, settled as one, then they separate by themselves.
  await page.goto(`/admin/${accountId}/tables/`);
  await tile("Table 1").locator("summary", { hasText: "Join tables" }).click();
  await tile("Table 1").getByRole("group", { name: "Join with Table 1" }).getByLabel("Table 2", { exact: true }).check();
  await tile("Table 1").getByRole("button", { name: "Join tables" }).click();
  await expect(tile("Table 1 + Table 2")).toContainText("Joined tables");
  await expect(tile("Table 1 + Table 2")).toContainText("4 seats");
  await expect(page.locator(".admin-table-tile").filter({ has: page.getByRole("heading", { name: "Table 2", exact: true }) })).toHaveCount(0);
  const table2Id = sql(`select id from public.qr_links where account_id = '${accountId}' and label = 'Table 2'`);
  const bigOrder = sql(`with o as (insert into public.orders (account_id, outlet_id, qr_link_id, number, table_label, total, client_hash, status) values ('${accountId}', '${outletId}', '${table2Id}', 90, 'Table 2', 180, 'admin-flow-joined', 'accepted') returning id) select id from o`);
  await page.reload();
  await expect(tile("Table 1 + Table 2")).toContainText("₹180 · 1 order");
  await tile("Table 1 + Table 2").getByText("Orders and bill").click();
  await expect(tile("Table 1 + Table 2").locator(".admin-table-orders")).toContainText("#90 · Table 2");
  await fits("Table board with joined tables");
  await tile("Table 1 + Table 2").screenshot({ path: "test-results/admin-table-joined.png" });
  page.once("dialog", d => d.accept());
  await tile("Table 1 + Table 2").getByRole("button", { name: "Bill settled · ₹180" }).click();
  await expect(tile("Table 2")).toContainText("Bill settled ₹180");
  await expect(tile("Table 1")).toContainText("Free");
  assert.equal(sql(`select count(*) from public.qr_links where account_id = '${accountId}' and joined_to is not null`), "0");
  // Joined by mistake: staff separate them.
  await tile("Table 3").locator("summary", { hasText: "Join tables" }).click();
  await tile("Table 3").getByRole("group", { name: "Join with Table 3" }).getByLabel("Table 4", { exact: true }).check();
  await tile("Table 3").getByRole("button", { name: "Join tables" }).click();
  // Still open from joining, or closed after a refresh: open it if needed.
  const joinBox = tile("Table 3 + Table 4").locator("details.admin-table-join");
  if (!(await joinBox.evaluate(d => d.open))) await joinBox.locator("summary").click();
  page.once("dialog", d => { assert.match(d.message(), /Separate Table 3 \+ Table 4\?/); d.accept(); });
  await tile("Table 3 + Table 4").getByRole("button", { name: "Separate tables" }).click();
  await expect(tile("Table 4")).toContainText("Free");
  await expect(tile("Table 3")).toBeVisible();
  sql(`delete from public.orders where id = '${bigOrder}'`);
  sql(`delete from public.orders where id in ('${tableOrder[0]}', '${friendOrder[0]}', '${secondOrder[0]}')`);
  sql(`delete from public.table_parties p where account_id = '${accountId}' and not exists (select 1 from public.orders o where o.party_id = p.id)`);
  await page.goto(`/admin/${accountId}/orders/`);

  // Pausing stops new orders and tells guests why; they can still read the menu and
  // follow their earlier order.
  page.once("dialog", d => d.accept());
  await page.getByRole("button", { name: "Pause orders" }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  guestPage = await guest(`/${SLUG}/menu/?t=${code}`);
  await expect(guestPage.locator(".restaurant-dish").first()).toBeVisible();
  await expect(guestPage.locator(".order-add-button")).toHaveCount(0);
  await expect(guestPage.getByRole("status").filter({ hasText: "Ordering from the table is paused right now." })).toBeVisible();
  await expect(guestPage.locator(".order-hint-paused")).toContainText("Please order with our staff.");
  await expect(guestPage.getByText("To order, scan the QR code on your table.")).toHaveCount(0);
  await expect(guestPage.locator(".order-bar-recent")).toContainText("Your order 1");
  await guestPage.screenshot({ path: "test-results/guest-ordering-paused.png" });
  await guestPage.close();
  await page.getByRole("button", { name: "Start taking orders" }).click();
  await expect(page.getByText("Taking orders", { exact: true })).toBeVisible();
  guestPage = await guest(`/${SLUG}/menu/?t=${code}`);
  await expect(guestPage.locator(".order-add-button").first()).toBeVisible();
  await expect(guestPage.locator(".order-hint-paused")).toHaveCount(0);
  await guestPage.close();
  sql(`update public.qr_links set label = '${firstLabel}' where account_id = '${accountId}'`);

  // ---- Tablets and computers: side bar from 1024px, all three order columns from a tablet --
  for (const size of [{ width: 768, height: 1024 }, { width: 1280, height: 800 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(size);
    await page.goto(`/admin/${accountId}/orders/`);
    const wide = size.width >= 1024;
    await expect(page.locator(".admin-side"), `side bar at ${size.width}`).toBeVisible({ visible: wide });
    await expect(page.locator(".admin-tabbar"), `bottom tabs at ${size.width}`).toBeVisible({ visible: !wide });
    for (const column of ["new", "preparing", "done"]) await expect(page.locator(`#orders-${column}`)).toBeVisible();
    await expect(page.locator(".admin-board-switch")).toBeHidden();
    await expect(page.locator(".admin-order").filter({ hasText: "#1 · Table 7" })).toBeVisible();
    await fits(`Orders at ${size.width}`);
    await page.getByRole("link", { name: "Menus", exact: true }).click();
    await page.getByRole("link", { name: /^Menu\b/ }).first().click();
    await expect(page.locator(".admin-dish").first()).toBeVisible();
    await fits(`Menu editor at ${size.width}`);
    // On a computer Publish sits in its own column beside the dishes.
    const publish = await page.locator(".admin-sticky-publish").boundingBox();
    const dishes = await page.locator(".admin-category").first().boundingBox();
    assert.equal(publish.x > dishes.x + dishes.width, size.width >= 1280, `publish beside the dishes at ${size.width}`);
    if (size.width === 1280) await page.screenshot({ path: "test-results/admin-editor-desktop.png" });
  }
  await page.goto(`/admin/${accountId}/orders/`);
  await expect(page.locator(".admin-order").first()).toBeVisible();
  await page.screenshot({ path: "test-results/admin-orders-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });

  // ---- Staff invites a new person; the email link sets a password -----------------------
  await page.goto(`/admin/${accountId}/team/`);
  await expect(page.getByText(OWNER.email)).toBeVisible();
  await page.locator("section[aria-labelledby=invite-heading]").getByLabel("Email").fill(INVITEE);
  await page.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.locator(".admin-message").filter({ hasText: "Invitation sent" })).toBeVisible();

  // Without email: staff creates a manager's login with a temporary password, shown once.
  const TEMP = "admin-test-temp@example.test";
  const addSection = page.locator("section[aria-labelledby=add-heading]");
  await addSection.getByLabel("Email").fill(TEMP);
  await addSection.getByRole("button", { name: "Create login" }).click();
  const created = addSection.locator(".admin-message");
  await expect(created).toContainText(`Login created for ${TEMP}. Temporary password:`);
  const firstTemp = /Temporary password: ([a-z0-9-]{14})/.exec(await created.textContent())[1];
  assert.equal(sql(`select m.role from public.memberships m join auth.users u on u.id = m.user_id where u.email = '${TEMP}' and m.account_id = '${accountId}'`), "manager");
  await fits("Team with a temporary password");
  await page.screenshot({ path: "test-results/admin-team-temporary-password.png" });
  // An existing login only gets access; its password is left alone.
  await addSection.getByLabel("Email").fill(OWNER.email);
  await addSection.getByRole("button", { name: "Create login" }).click();
  await expect(addSection.locator(".admin-message")).toContainText(`${OWNER.email} already had a login`);
  // The manager signs in with it and must choose their own password before anything else.
  const tempContext = await browser.newContext({ baseURL: base, viewport: { width: 390, height: 844 } });
  const tempPage = await tempContext.newPage();
  const signInAs = async (email, password) => {
    await tempPage.goto("/admin/login/");
    await tempPage.getByLabel("Email").fill(email);
    await tempPage.getByLabel("Password").fill(password);
    await tempPage.getByRole("button", { name: "Sign in" }).click();
  };
  await signInAs(TEMP, firstTemp);
  await expect(tempPage).toHaveURL(/\/admin\/password\/$/);
  await expect(tempPage.getByText("You signed in with a temporary password.")).toBeVisible();
  await tempPage.goto(`/admin/${accountId}/orders/`);
  await expect(tempPage).toHaveURL(/\/admin\/password\/$/, { timeout: 10_000 });
  await tempPage.getByLabel("New password").fill(firstTemp);
  await tempPage.getByLabel("Type it again").fill(firstTemp);
  await tempPage.getByRole("button", { name: "Save password" }).click();
  await expect(tempPage.locator(".admin-message.is-error")).toContainText("different from your current one");
  await tempPage.getByLabel("New password").fill("Manager2026own");
  await tempPage.getByLabel("Type it again").fill("Manager2026own");
  await tempPage.getByRole("button", { name: "Save password" }).click();
  await expect(tempPage.getByText("Your password is saved.")).toBeVisible();
  assert.equal(sql(`select raw_app_meta_data->>'must_change_password' from auth.users where email = '${TEMP}'`), "false");
  await tempPage.goto(`/admin/${accountId}/orders/`);
  await expect(tempPage.getByRole("heading", { level: 1, name: "Admin Test Bistro" })).toBeVisible();
  // Staff can issue a new temporary password; the old one stops working and the change is required again.
  page.once("dialog", d => d.accept());
  const tempRow = page.locator(".admin-list > li").filter({ hasText: TEMP });
  await tempRow.getByRole("button", { name: "New temporary password" }).click();
  const resetMessage = tempRow.locator(".admin-message").filter({ hasText: "temporary password" });
  await expect(resetMessage).toContainText(`New temporary password for ${TEMP}:`);
  const secondTemp = /: ([a-z0-9-]{14}) —/.exec(await resetMessage.textContent())[1];
  assert.notEqual(secondTemp, firstTemp);
  await tempContext.clearCookies();
  await signInAs(TEMP, "Manager2026own");
  await expect(tempPage.locator(".admin-message.is-error")).toContainText("don't match");
  await signInAs(TEMP, secondTemp);
  await expect(tempPage).toHaveURL(/\/admin\/password\/$/);
  await tempContext.close();
  // Staff logins can't be reset from a restaurant's team.
  const staffMember = userId(STAFF.email);
  sql(`insert into public.memberships (account_id, user_id, role) values ('${accountId}', '${staffMember}', 'manager')`);
  await page.reload();
  page.once("dialog", d => d.accept());
  const staffRow = page.locator(".admin-list > li").filter({ hasText: STAFF.email });
  await staffRow.getByRole("button", { name: "New temporary password" }).click();
  await expect(staffRow.locator(".admin-message").filter({ hasText: "staff" })).toContainText("GRWSURE staff login");
  sql(`delete from public.memberships where account_id = '${accountId}' and user_id = '${staffMember}'`);
  // Each device controls its own notifications from Settings.
  await page.goto(`/admin/${accountId}/settings/`);
  await expect(page.getByRole("heading", { name: "New-order notifications" })).toBeVisible();
  await expect(page.locator("#notifications-heading + p")).not.toHaveText("Checking this device…");
  await page.locator("#notifications-heading").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/admin-notifications-settings.png" });
  // Signing out stops this browser's notifications for the person who signed out.
  await context.addCookies([{ name: "grwsure_push", value: phones.staff.endpoint, url: base }]);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/login\/$/);
  assert.equal(sql(`select count(*) from public.push_subscriptions where endpoint = '${phones.staff.endpoint}'`), "0");
  assert.equal(sql(`select count(*) from public.push_subscriptions where endpoint = '${phones.owner.endpoint}'`), "1");

  // Opening the link alone uses nothing: a scanner fetching it leaves the token valid.
  const inviteLink = await latestLink(INVITEE);
  assert.equal((await fetch(inviteLink, { redirect: "manual" })).status, 200);
  // A form on another website cannot use the token.
  const forged = await fetch(`${base}/auth/confirm/`, { method: "POST", redirect: "manual", headers: { origin: "https://evil.example", "content-type": "application/x-www-form-urlencoded" }, body: new URL(inviteLink).searchParams.toString() });
  assert.equal(forged.headers.get("location"), "/admin/login/?error=link");
  await page.goto(inviteLink);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose your password" })).toBeVisible();
  await page.getByLabel("New password").fill("Invited2026pass");
  await page.getByLabel("Type it again").fill("Invited2026pass");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByText("Your password is saved.")).toBeVisible();
  await page.getByRole("link", { name: "Admin Test Bistro" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Admin Test Bistro" })).toBeVisible();
  await page.goto(inviteLink);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/error=link/); // a used link is refused
  await page.context().clearCookies();

  // ---- The owner sees only their own restaurant ----------------------------------------
  await page.goto("/admin/login/");
  await page.getByLabel("Email").fill(OWNER.email);
  await page.getByLabel("Password").fill(OWNER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Admin Test Bistro" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Team" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Report" })).toHaveCount(0); // Standard plan
  const demoAccount = sql("select account_id from public.outlets where slug = 'kaveri-kitchen'");
  const notFound = async (path, message) => {
    await page.goto(path);
    await expect(page.getByText(/could not be found/i), message).toBeVisible();
    await expect(page.locator(".admin-card, .admin-tabs")).toHaveCount(0);
  };
  await notFound(`/admin/${demoAccount}/`, "another customer's account is not found");
  await notFound(`/admin/${demoAccount}/guests/`, "another customer's guest list is not found");
  await notFound(`/admin/${demoAccount}/orders/`, "another customer's orders are not found");
  await notFound("/admin/plans/", "owners cannot open the plan editor");
  const demoMenu = sql(`select id from public.menus where account_id = '${demoAccount}' and slug = 'menu'`);
  await page.goto(`/admin/preview/${demoMenu}/`);
  await expect(page.getByText(/could not be found/i), "another customer's draft preview is not found").toBeVisible();
  await expect(page.locator(".restaurant-dish")).toHaveCount(0);
  // Their own account's tabs stay; the team page itself is not found.
  await page.goto(`/admin/${accountId}/team/`);
  await expect(page.getByText(/could not be found/i)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Invite someone" })).toHaveCount(0);
  const otherQr = sql(`select id from public.qr_links where account_id = '${demoAccount}' limit 1`);
  assert.equal((await page.request.get(`/admin/${demoAccount}/qr/${otherQr}/png/`)).status(), 404, "another customer's QR file is not found");

  await page.goto(`/admin/${accountId}/feedback/`);
  await expect(page.locator(".admin-feedback")).toContainText("Crispy gobi");
  await expect(page.locator(".admin-feedback")).toContainText("Menu · Menu"); // menu title · table label
  await page.getByRole("button", { name: "Hide from ratings" }).click();
  await expect(page.locator(".admin-feedback")).toHaveClass(/is-hidden/);
  assert.equal(sql(`select is_hidden from public.feedback where account_id = '${accountId}'`), "t");

  await page.goto(`/admin/${accountId}/guests/`);
  await expect(page.getByText("+919876543210")).toBeVisible();
  const csvResponse = await page.request.get(`/admin/${accountId}/guests/export/`);
  const csv = await csvResponse.text();
  assert.match(csv, /'\+919876543210/, "phone numbers are exported as text, not formulas");
  assert.match(csvResponse.headers()["content-disposition"], /attachment; filename="guest-list-/);
  await fits("Guest list");

  // Owners can edit venue details but not the web address.
  await page.goto(`/admin/${accountId}/settings/`);
  await expect(page.getByLabel("Web address")).toHaveAttribute("readonly", "");
  await page.getByLabel("Google review link").fill("http://not-secure.example");
  await page.getByRole("button", { name: "Save venue" }).click();
  await expect(page.locator(".admin-message.is-error")).toContainText("https://");
  await page.getByLabel("Google review link").fill("https://g.page/r/admin-test");
  await page.getByRole("button", { name: "Save venue" }).click();
  await expect(page.locator(".admin-message").filter({ hasText: "Saved" })).toBeVisible();

  // ---- Forgotten password: email link, new password ------------------------------------
  await page.context().clearCookies();
  await page.goto("/admin/forgot/");
  await page.getByLabel("Email").fill(OWNER.email);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.locator(".admin-message")).toContainText("If that email has an admin login");
  await page.goto(await latestLink(OWNER.email));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("New password").fill("onlyletters");
  await page.getByLabel("Type it again").fill("onlyletters");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.locator(".admin-message.is-error")).toContainText("at least 10 characters");
  await page.getByLabel("New password").fill("OwnerReset2026");
  await page.getByLabel("Type it again").fill("OwnerReset2026");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByText("Your password is saved.")).toBeVisible();
  // The new password works for the next sign-in.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/login\/$/);
  await page.getByLabel("Email").fill(OWNER.email);
  await page.getByLabel("Password", { exact: true }).fill("OwnerReset2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Admin Test Bistro" })).toBeVisible();

  assert.deepEqual(errors, [], "no browser errors");
  console.log("Admin flow checks passed. Screenshot: test-results/admin-editor-phone.png");
} finally {
  await browser.close();
  await cleanup();
  server?.kill();
  pushService.close();
}
