import { test, expect, type Page } from "@playwright/test";
import jsQR from "jsqr";
import { PNG } from "pngjs";

/** Reads the QR code in a screenshot of the hero stage, as a phone camera would. */
async function scanStage(page: Page) {
 const png=PNG.sync.read(await page.locator(".qr-stage").screenshot());
 return jsQR(new Uint8ClampedArray(png.data),png.width,png.height)?.data;
}

test("guest demo, order board, display picker and billing work",async({page})=>{
 const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto("/");
 await expect(page.getByRole("heading",{level:1})).toContainText("One little scan");
 await page.locator("#demo").scrollIntoViewIfNeeded();
 await page.getByRole("button",{name:"Preview the thank-you"}).click();
 await expect(page.getByRole("status")).toContainText("Choose a star rating");
 await page.getByRole("button",{name:"Meals",exact:true}).click();
 await expect(page.locator(".dish")).toHaveCount(3);
 await page.getByLabel("Veg only").check();
 await expect(page.locator(".dish")).toHaveCount(1);
 await expect(page.locator(".dish")).toContainText("South Indian Meals");
 await page.getByRole("button",{name:"1 star",exact:true}).click();
 await page.getByRole("button",{name:"Preview the thank-you"}).click();
 await expect(page.getByRole("status")).toContainText("1-star feedback");
 await expect(page.getByRole("status")).toContainText("No message was sent");
 await page.getByRole("button",{name:"5 stars",exact:true}).click();
 await expect(page.getByRole("status")).toHaveCount(0);
 await page.getByRole("button",{name:"Preview the thank-you"}).click();
 await expect(page.getByRole("status")).toContainText("5-star feedback");

 // The sample order screen: accepting moves an order across, and the sample can start over.
 const column=(name:string)=>page.locator(".board-column").filter({has:page.getByRole("heading",{name:new RegExp("^"+name)})});
 await expect(column("New").locator(".board-order")).toHaveCount(2);
 await page.getByRole("button",{name:"Accept order 14"}).click();
 await expect(column("New").locator(".board-order")).toHaveCount(1);
 await expect(column("Preparing").locator(".board-order")).toHaveCount(2);
 await page.getByRole("button",{name:"Served order 14"}).click();
 await expect(column("Served")).toContainText("#14 Table 4");
 await expect(page.getByRole("button",{name:"Start the sample again"})).toHaveCount(0);
 await page.getByRole("button",{name:"Accept order 13"}).click();
 await page.getByRole("button",{name:"Served order 13"}).click();
 await page.getByRole("button",{name:"Served order 12"}).click();
 await page.getByRole("button",{name:"Start the sample again"}).click();
 await expect(column("New").locator(".board-order")).toHaveCount(2);

 await page.getByRole("button",{name:"Entrance A-frame"}).click();
 await expect(page.locator(".display-image img")).toHaveAttribute("src","/images/entrance.webp");
 await expect(page.locator(".pricing-placeholder")).toContainText("Illustrative pricing");
 await page.getByRole("button",{name:/Yearly/}).click();
 await expect(page.locator(".plan-price").nth(1)).toHaveText("₹9,990/year");
 await page.getByRole("button",{name:"Monthly",exact:true}).click();
 await expect(page.locator(".plan-price").nth(1)).toHaveText("₹999/month");
 await page.locator("summary").filter({hasText:"Does this take orders or payments?"}).click();
 await expect(page.locator("details[open]")).toContainText("order from their table");
 await expect(page.locator("details[open]")).toContainText("Online payments and billing software integrations are not included");
 await expect(page.getByRole("link",{name:"Let's talk Standard"})).toHaveAttribute("href",/Standard%20QR%20Menu%20plan/);
 await expect(page.locator(".plan").nth(1).locator("li").filter({hasText:"WhatsApp"})).toContainText("Coming soon");
 await expect(page.locator(".plan").nth(0).locator(".soon-badge")).toHaveCount(0);
 const icons=await page.evaluate(async()=>Promise.all(["/favicon.ico",...[...document.querySelectorAll("link[rel~=icon],link[rel=apple-touch-icon]")].map(l=>(l as HTMLLinkElement).href)].map(async u=>{const r=await fetch(u);return u+" "+r.status+" "+r.headers.get("content-type")})));
 expect(icons.length).toBeGreaterThanOrEqual(3);for(const icon of icons)expect(icon).toMatch(/ 200 image\//);
 expect(errors).toEqual([]);
});

for(const size of [{width:1440,height:1000},{width:1280,height:800},{width:1024,height:768},{width:820,height:1100},{width:390,height:844},{width:320,height:740}]){
 test("layout, images and tap sizes at "+size.width,async({page})=>{
 await page.setViewportSize(size);await page.goto("/");await page.evaluate(()=>document.fonts.ready);
 await expect(page.locator(".qr-stage")).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.locator(".display-image").scrollIntoViewIfNeeded();await expect(page.locator(".display-image img")).toBeVisible();await page.locator(".display-image img").evaluate((img:HTMLImageElement)=>img.decode());
 // Load every lazy image, then make sure none is broken.
 await page.evaluate(async()=>{for(const img of document.querySelectorAll("img")){img.loading="eager";await img.decode().catch(()=>{})}});
 const missing=await page.locator("img").evaluateAll(imgs=>(imgs as HTMLImageElement[]).filter(i=>!i.complete||i.naturalWidth===0).map(i=>i.src));
 expect(missing).toEqual([]);
 // Everything a finger has to hit is at least 40px tall (the header's text links only show on wide screens).
 const small=await page.evaluate(()=>[...document.querySelectorAll<HTMLElement>("main a,main button,main summary,header a,header button,footer a")].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height<40&&!e.closest(".top-links")}).map(e=>(e.textContent||e.getAttribute("aria-label")||e.tagName).trim()+" "+Math.round(e.getBoundingClientRect().height)));
 expect(small).toEqual([]);
 await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));await page.screenshot({path:"test-results/home-"+size.width+".png",fullPage:true});
 });
}

// Guest pages are read on phones at the table: nothing may run off the side, and every
// control has to be big enough for a thumb.
for(const path of ["/demo/","/menus/christmas/","/menus/indian-special/","/menus/diwali/"]){
 for(const size of [{width:320,height:740},{width:390,height:844},{width:1280,height:800}]){
  test("guest page "+path+" fits and is easy to tap at "+size.width,async({page})=>{
  const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  await page.setViewportSize(size);await page.goto(path);await page.evaluate(()=>document.fonts.ready);
  await expect(page.locator("h1")).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const small=await page.evaluate(()=>[...document.querySelectorAll<HTMLElement>(".guest a,.guest button,.guest input[type=checkbox],.guest summary")].filter(e=>{
   const target=e.matches("input")?e.closest("label")??e:e;const r=target.getBoundingClientRect();
   return r.width>0&&!e.classList.contains("skip-link")&&(r.height<40||r.width<40);
  }).map(e=>(e.textContent||e.getAttribute("aria-label")||e.tagName).trim().slice(0,40)));
  expect(small).toEqual([]);
  // The category bar stays reachable while scrolling through the dishes.
  const bar=page.locator(path==="/demo/"?".menu-bar":".event-categories");
  await page.evaluate(()=>window.scrollTo({top:document.body.scrollHeight*0.6,behavior:"instant"}));
  await expect(bar).toBeInViewport();
  expect(errors).toEqual([]);
  });
 }
}

// The sticky bars are see-through white and rely on their blur to hide the text scrolling
// under them. Writing both backdrop-filter and -webkit-backdrop-filter in the source made
// the production CSS minifier keep only the prefixed one, which Chrome ignores. Run this
// against `next start`: the dev server does not minify, so it cannot catch that.
test("sticky bars blur what scrolls under them",async({page})=>{
 for(const [path,selectors] of [["/",[".top"]],["/demo/",[".guest-top",".menu-bar"]],["/menus/christmas/",[".event-topbar",".event-categories"]]] as const){
  await page.goto(path);
  for(const selector of selectors){
   expect(await page.locator(selector).first().evaluate(e=>getComputedStyle(e).backdropFilter),path+" "+selector).toBe("blur(12px)");
  }
 }
});

test("the hero QR code scans to the demo menu, in 3D and without it",async({page,browser})=>{
 // Reduced motion: the 3D scene is never loaded and the plain code is shown.
 const calm=await browser.newPage({reducedMotion:"reduce",viewport:{width:1280,height:800}});
 const scripts:string[]=[];calm.on("request",r=>{if(r.resourceType()==="script")scripts.push(r.url())});
 await calm.goto("/",{waitUntil:"networkidle"});await calm.waitForTimeout(3500);
 await expect(calm.locator(".qr-stage")).toHaveAttribute("data-live","false");
 const flat=await scanStage(calm);
 expect(flat).toMatch(/^https?:\/\/.+\/demo\/$/);
 const calmScripts=scripts.length;
 await calm.close();

 await page.setViewportSize({width:1280,height:800});
 const all:string[]=[];page.on("request",r=>{if(r.resourceType()==="script")all.push(r.url())});
 await page.goto("/",{waitUntil:"networkidle"});
 await expect(page.locator(".qr-stage")).toHaveAttribute("data-live","true",{timeout:15000});
 expect(all.length).toBeGreaterThan(calmScripts); // the 3D code arrived as its own, later download
 await page.waitForTimeout(3200); // the tiles settle
 expect(await scanStage(page)).toBe(flat);
 // Tilted towards a corner, it still scans.
 const box=(await page.locator(".qr-stage").boundingBox())!;
 await page.mouse.move(box.x+box.width*.9,box.y+box.height*.15);await page.waitForTimeout(1500);
 expect(await scanStage(page)).toBe(flat);
});

test("a phone is told to tap the code, a computer to scan it",async({browser})=>{
 const phone=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 await phone.goto("/");
 await expect(phone.locator(".tip-tap")).toBeVisible();await expect(phone.locator(".tip-scan")).toBeHidden();
 await expect(phone.locator(".qr-flat")).toHaveAttribute("href","/demo/");
 await phone.close();
 const desk=await browser.newPage({viewport:{width:1280,height:800}});
 await desk.goto("/");
 await expect(desk.locator(".tip-scan")).toBeVisible();await expect(desk.locator(".tip-tap")).toBeHidden();
 await desk.close();
});

test("reduced motion keeps complete content and usable controls",async({page})=>{
 await page.emulateMedia({reducedMotion:"reduce"});await page.goto("/");
 await expect(page.locator(".journey-step")).toHaveCount(4);
 for(const title of ["The menu arrives before the waiter.","They order from the table. You see it at once.","Every dish has a story. Let guests add theirs.","The meal ends. The connection doesn't."])await expect(page.getByRole("heading",{name:title})).toBeVisible();
 await expect(page.getByRole("link",{name:"Book your free demo"})).toHaveAttribute("href",/^https:\/\/wa.me\/916380111799/);
});

test("scrolling moves the pinned phone through the visit on a desktop",async({page})=>{
 await page.setViewportSize({width:1280,height:800});await page.emulateMedia({reducedMotion:"reduce"});
 const errors:string[]=[];page.on("console",msg=>{if(msg.type()==="error")errors.push(msg.text())});
 await page.goto("/");
 for(const [index,screen] of ["scan","order","rate","thanks"].entries()){
 await page.locator(".journey-step").nth(index).evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
 await expect(page.locator(".journey-phone")).toHaveAttribute("data-active",screen);
 }
 expect(errors).toEqual([]);
});

test("on a phone every step of the visit shows its own screen",async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto("/");
 await expect(page.locator(".journey-visual")).toBeHidden();
 for(const index of [0,1,2,3]){const screen=page.locator(".journey-step").nth(index).locator(".journey-inline");await screen.scrollIntoViewIfNeeded();await expect(screen).toBeVisible()}
});

test("keyboard access reaches the main content",async({page})=>{
 await page.goto("/");await page.keyboard.press("Tab");
 await expect(page.getByRole("link",{name:"Skip to content"})).toBeFocused();
 await page.keyboard.press("Enter");await expect(page).toHaveURL(/#main$/);
 await expect(page.getByRole("heading",{level:1})).toBeVisible();
});
