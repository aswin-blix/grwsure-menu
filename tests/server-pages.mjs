// Browser checks against the built app running in server mode, with local Supabase.
//   npm run build && node tests/server-pages.mjs
// Starts `next start` itself (or uses BASE_URL), loads temporary test restaurants into
// the local database (SUPABASE_DB_URL, or `supabase status`) and removes them after.
// Writes screenshots to test-results/.
import { execFileSync, spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import jsQR from "jsqr";
import { chromium, expect } from "@playwright/test";
import {eventMenus, eventMenuUrl} from "../lib/event-menus.mjs";
import {demoDishes,specials,todayOffer} from "../lib/demo-menu.mjs";
import {menu as previewMenu} from "../lib/content.mjs";

const dbUrl = process.env.SUPABASE_DB_URL || JSON.parse(execFileSync("npx", ["supabase", "status", "-o", "json"], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]})).DB_URL;
const sql = query => execFileSync("psql", [dbUrl, "-X", "-At", "-v", "ON_ERROR_STOP=1", "-c", query], {encoding: "utf8"}).trim();
const cleanup = () => sql("delete from public.accounts where id in ('7e570000-0000-4000-8000-00000000000a', '7e570000-0000-4000-8000-00000000000b')");
const demoAccount = "(select account_id from public.outlets where slug = 'kaveri-kitchen')";

const port = 3310;
const base = process.env.BASE_URL || `http://127.0.0.1:${port}`;
let server;
if (!process.env.BASE_URL) {
  server = spawn("npx", ["next", "start", "-p", String(port), "-H", "127.0.0.1"], {stdio: ["ignore", "ignore", "inherit"]});
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + "/")).ok) break; } catch {}
    if (i > 60) throw new Error("next start did not come up");
    await new Promise(resolve => setTimeout(resolve, 500));
  }
}

cleanup();
execFileSync("psql", [dbUrl, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", "tests/fixtures/guest-test-data.sql"], {stdio: ["ignore", "ignore", "inherit"]});
const demoFeedbackBefore = sql(`select count(*) from public.feedback where account_id = ${demoAccount}`);

const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||"msedge"});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 const failures=[];const errors=[];
 page.on("response",r=>{if(r.status()>=400&&!r.url().endsWith("/favicon.ico"))failures.push(r.status()+" "+r.url())});
 page.on("pageerror",e=>errors.push(e.message));
 const fits=async(width,label)=>{await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,label+" must fit "+width+"px")};

 // ---- Presentation homepage ----------------------------------------------------------
 await page.goto(base+"/",{waitUntil:"networkidle"});
 await page.evaluate(()=>document.fonts.ready);
 await expect(page.getByRole("heading",{level:1})).toContainText("One little scan");
 await page.getByRole("button",{name:"Meals",exact:true}).click();
 await expect(page.locator(".dish")).toHaveCount(previewMenu.filter(dish=>dish.category==="Meals").length);
 await page.getByRole("button",{name:"Entrance A-frame"}).click();
 await expect(page.locator(".display-image img")).toHaveAttribute("src","/images/entrance.webp");
 await page.locator(".display-image img").evaluate(img=>img.decode());
 await expect(page.locator(".pricing-placeholder")).toContainText("Illustrative pricing");
 await page.getByRole("button",{name:/Yearly/}).click();
 await expect(page.locator(".plan-price").nth(1)).toHaveText("₹9,990/year");
 assert.equal(await page.evaluate(()=>document.fonts.check('16px '+getComputedStyle(document.body).fontFamily.split(",")[0])),true);
 await fits(390,"Presentation");
 // The hero's code (3D once it has loaded) scans to the demo menu on the site's own address.
 await page.setViewportSize({width:1440,height:1000});
 await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
 await expect(page.locator(".qr-stage")).toHaveAttribute("data-live","true",{timeout:15000});
 await page.waitForTimeout(3200);
 const qrPixels=PNG.sync.read(await page.locator(".qr-stage").screenshot());
 assert.match(jsQR(new Uint8ClampedArray(qrPixels.data),qrPixels.width,qrPixels.height)?.data??"",/^https?:\/\/.+\/demo\/$/,"The hero QR must scan to the demo menu");

 // ---- Original JSON demo menu --------------------------------------------------------
 await page.getByRole("link",{name:"Open the demo menu",exact:true}).click();
 await page.waitForLoadState("networkidle");
 await expect(page).toHaveURL(new RegExp("/demo/$"));
 await expect(page.getByRole("heading",{level:1})).toContainText("Kaveri");
 await expect(page.locator(".special-dish")).toHaveCount(2);
 await expect(page.locator(".special-dish").first()).toContainText("₹"+specials[0].price);
 await expect(page.locator(".today-offer")).toContainText("₹"+todayOffer.price);
 await expect(page.locator(".restaurant-dish")).toHaveCount(demoDishes.length);
 await expect(page.locator(".restaurant-dish .dish-image[data-placeholder=true]")).toHaveCount(demoDishes.filter(dish=>!dish.image).length);
 await expect(page.locator(".restaurant-dish").first()).toContainText("sample rating");
 await expect(page.getByRole("searchbox")).toHaveCount(0);
 await page.getByRole("button",{name:"Biryani",exact:true}).click();
 await expect(page.locator(".restaurant-dish")).toHaveCount(demoDishes.filter(dish=>dish.category==="Biryani").length);
 await page.getByLabel("Vegetarian only").check();
 await expect(page.locator(".restaurant-dish")).toHaveCount(demoDishes.filter(dish=>dish.category==="Biryani"&&dish.veg).length);
 await page.getByRole("button",{name:"All",exact:true}).click();
 await expect(page.locator(".restaurant-dish")).toHaveCount(demoDishes.filter(dish=>dish.veg).length);
 await page.getByLabel("Vegetarian only").uncheck();
 await expect(page.locator("form, textarea")).toHaveCount(0);
 await mkdir("test-results",{recursive:true});
 await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
 await page.screenshot({path:"test-results/demo-desktop.png",fullPage:true});
 for(const width of [390,320])await fits(width,"Demo");
 await page.getByRole("link",{name:"Back to the QR presentation"}).click();
 await expect(page).toHaveURL(new RegExp("/#demo$"));
 await expect(page.locator("#demo")).toBeInViewport();
 await expect(page.locator(".event-qr-card")).toHaveCount(3);
 for(const menu of eventMenus){
  const card=page.locator(".event-qr-card").filter({has:page.locator('a[href="/menus/'+menu.slug+'/"]')});
  await expect(card).toHaveCount(1);
  const qr=card.locator("img");
  await qr.scrollIntoViewIfNeeded();
  await qr.evaluate(img=>img.decode());
  const pixels=PNG.sync.read(await qr.screenshot());
  assert.equal(jsQR(new Uint8ClampedArray(pixels.data),pixels.width,pixels.height)?.data,eventMenuUrl(menu.slug),menu.slug+" QR must scan to its own menu");
 }
 for(const menu of eventMenus){
  const response=await page.goto(base+"/menus/"+menu.slug+"/",{waitUntil:"networkidle"});
  assert.equal(response.status(),200);
  await expect(page.locator(".event-menu")).toHaveAttribute("data-theme",menu.theme);
  await expect(page.getByRole("heading",{level:1})).toHaveText(menu.title);
  const allDishes=menu.sections.flatMap(section=>section.items);
  await expect(page.locator(".event-dish")).toHaveCount(allDishes.length);
  for(const href of await page.locator(".event-categories a").evaluateAll(links=>links.map(link=>link.getAttribute("href")))) await expect(page.locator(href)).toHaveCount(1);
  await page.getByRole("checkbox",{name:"Vegetarian only"}).check();
  await expect(page.locator(".event-dish")).toHaveCount(allDishes.filter(dish=>dish.veg===true).length);
  await page.getByRole("checkbox",{name:"Vegetarian only"}).uncheck();
  await expect(page.locator("form, textarea")).toHaveCount(0);
  await fits(320,menu.slug);
  await page.setViewportSize({width:1440,height:1000});
 }

 // ---- Demo restaurant from the database ----------------------------------------------
 await page.goto(base+"/kaveri-kitchen/",{waitUntil:"networkidle"});
 await expect(page.locator(".outlet-menus li")).toHaveCount(4);
 await page.goto(base+"/q/kkmenu/",{waitUntil:"networkidle"});
 await expect(page).toHaveURL(base+"/kaveri-kitchen/menu/?t=kkmenu");
 await expect(page.getByRole("heading",{level:1})).toContainText("Kaveri");
 await expect(page.locator(".demo-notice")).toBeVisible();
 await expect(page.locator(".special-dish")).toHaveCount(2);
 await expect(page.locator(".today-offer")).toContainText("₹"+todayOffer.price);
 await expect(page.locator(".today-offer")).toContainText("Save ₹"+(todayOffer.regularPrice-todayOffer.price));
 await expect(page.locator(".restaurant-dish")).toHaveCount(demoDishes.length);
 await expect(page.locator(".menu-rating")).toHaveCount(0);
 await page.getByRole("radio",{name:"5 stars"}).first().click();
 await page.getByLabel("Mobile number").fill("9876543210");
 await page.getByRole("checkbox",{name:/may contact me/}).check();
 await page.getByRole("button",{name:"Send feedback"}).click();
 await expect(page.locator(".guest-feedback.done")).toContainText("nothing you entered was saved");
 assert.equal(sql(`select count(*) from public.feedback where account_id = ${demoAccount}`),demoFeedbackBefore,"Demo feedback must not be stored");
 assert.equal(sql(`select count(*) from public.guest_contacts where account_id = ${demoAccount}`),"0","Demo contacts must not be stored");
 await page.goto(base+"/kaveri-kitchen/diwali/",{waitUntil:"networkidle"});
 await expect(page.locator(".event-menu")).toHaveAttribute("data-theme","diwali");
 await expect(page.locator(".event-dish")).toHaveCount(eventMenus.find(menu=>menu.slug==="diwali").sections.flatMap(section=>section.items).length);

 // ---- A real restaurant on Standard ----------------------------------------------------
 await page.goto(base+"/test-bistro/",{waitUntil:"networkidle"});
 await expect(page.locator(".outlet-menus li")).toHaveCount(1); // draft unpublished, old event expired
 await expect(page.locator(".outlet-demo")).toHaveCount(0);
 const scansBefore=Number(sql("select coalesce(sum(scans),0) from public.scan_daily d join public.qr_links q on q.id = d.qr_link_id where q.code = 'testtable7'"));
 await page.goto(base+"/q/testtable7/",{waitUntil:"networkidle"});
 await expect(page).toHaveURL(base+"/test-bistro/menu/?t=testtable7");
 assert.equal(Number(sql("select sum(scans) from public.scan_daily d join public.qr_links q on q.id = d.qr_link_id where q.code = 'testtable7'")),scansBefore+1,"Scan must be counted");
 await expect(page.getByRole("heading",{level:1})).toContainText("Bistro");
 await expect(page.locator(".demo-notice, .sample-disclaimer, .demo-closing")).toHaveCount(0);
 await expect(page.getByText("sample",{exact:false})).toHaveCount(0);
 await expect(page.locator(".restaurant-dish")).toHaveCount(5); // the draft-only dish is not published
 await expect(page.getByText("Draft Only Dish")).toHaveCount(0);
 await page.getByRole("button",{name:"Tiffin",exact:true}).click();
 await expect(page.locator(".restaurant-dish")).toHaveCount(4);
 await expect(page.locator(".restaurant-dish.sold-out")).toHaveCount(1);
 await expect(page.locator(".restaurant-dish.sold-out")).toContainText("Egg Dosa");
 await expect(page.locator(".restaurant-dish").filter({hasText:"Ghee Roast"})).toContainText("★ 4.0 3 ratings");
 await expect(page.locator(".special-dish")).toHaveCount(1);
 await expect(page.locator(".today-offer")).toContainText("₹100");
 await expect(page.locator(".today-offer")).toContainText("Save ₹20");
 await page.getByRole("button",{name:"Send feedback"}).click();
 await expect(page.locator(".feedback-error")).toHaveText("Please choose a star rating.");
 await page.getByRole("radio",{name:"4 stars"}).first().click();
 await page.getByText("Rate individual dishes (optional)").click();
 await page.getByRole("radiogroup",{name:"Rating for Masala Dosa"}).getByRole("radio",{name:"5 stars"}).click();
 await page.getByLabel(/What did you love/).fill("Crisp dosa, great chutney.");
 await page.getByLabel("Name").fill("Asha");
 await page.getByLabel("Mobile number").fill("98765 43210");
 await page.getByRole("button",{name:"Send feedback"}).click();
 await expect(page.locator(".feedback-error")).toContainText("tick the box");
 await page.getByRole("checkbox",{name:/Test Bistro may contact me/}).check();
 await page.getByRole("button",{name:"Send feedback"}).click();
 await expect(page.locator(".guest-feedback.done")).toContainText("Thank you for visiting Test Bistro!");
 await expect(page.getByRole("link",{name:/Share your experience on Google/})).toHaveAttribute("href","https://g.page/r/test-bistro/review");
 assert.equal(sql("select count(*) from public.feedback f join public.qr_links q on q.id = f.qr_link_id where q.code = 'testtable7' and f.rating = 4 and f.comment = 'Crisp dosa, great chutney.'"),"1","Feedback is stored with its table");
 assert.equal(sql("select count(*) from public.feedback_dishes where dish_id = '7e570000-0000-4000-8000-0000000000e1' and rating = 5"),"1","Dish rating is stored");
 assert.equal(sql("select name || ' ' || phone from public.guest_contacts where account_id = '7e570000-0000-4000-8000-00000000000a'"),"Asha +919876543210","Contact is stored in international format");
 await fits(320,"Restaurant menu");
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:"test-results/restaurant-mobile.png",fullPage:true});
 await page.getByRole("link",{name:"Remove my number"}).click();
 await page.waitForLoadState("networkidle");
 await page.getByRole("button",{name:"Remove my number"}).click();
 await expect(page.getByRole("heading",{level:1})).toHaveText("Your number has been removed");
 assert.equal(sql("select count(*) from public.guest_contacts where account_id = '7e570000-0000-4000-8000-00000000000a' and unsubscribed_at is not null"),"1","Opt-out is recorded");

 // ---- A restaurant on Basic has no feedback form -------------------------------------
 await page.goto(base+"/plain-cafe/menu/",{waitUntil:"networkidle"});
 await expect(page.locator(".restaurant-dish")).toHaveCount(1);
 await expect(page.locator("form, textarea, .guest-feedback")).toHaveCount(0);
 await expect(page.locator(".restaurant-filters")).toHaveCount(1);

 // ---- Not found and inactive codes -------------------------------------------------------
 for(const path of ["/nope-here/","/test-bistro/draft/","/test-bistro/nope/"]){
  const html=await (await fetch(base+path)).text();
  assert.match(html,/could not be found/i,path+" must render not found");
  assert.match(html,/noindex/,path+" must not be indexed");
 }
 assert.equal((await fetch(base+"/q/zzzz9999/",{redirect:"manual"})).status,404);
 assert.equal((await fetch(base+"/q/BAD!/",{redirect:"manual"})).status,404);
 assert.equal((await fetch(base+"/optout/not-a-token/")).status,200);

 assert.deepEqual(failures,[]);assert.deepEqual(errors,[]);
 console.log("PASS: presentation, JSON demo menus and QR codes; database demo restaurant (no data stored); real restaurant menu with publishing, sold-out, ratings, offer, more than three dishes, QR redirect and scan count, feedback with table, dish rating, consent and opt-out; Basic plan without feedback; not-found pages; 320px layout; no failed requests or page errors.");
}finally{
 await browser.close();
 cleanup();
 server?.kill();
}
