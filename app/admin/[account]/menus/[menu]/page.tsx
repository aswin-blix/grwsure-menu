import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Submit } from "../../../../../components/admin/action-form";
import { Field, Notice, Pill } from "../../../../../components/admin/shell";
import { formatOptions, formatPricing } from "../../../../../lib/admin-fields.mjs";
import { isUuid, requireAccount } from "../../../../../lib/admin/auth";
import {
  addCategory, addDish, archiveCategory, bulkAddDishes, copyMenu, deleteDish, deleteMenu, makeVersionLive, moveCategory, moveDish,
  publishMenu, renameCategory, setSoldOut, unpublishMenu, updateDish, updateMenu,
} from "../../../../../lib/admin/menu-actions";
import { removeDishPhoto, uploadDishPhoto } from "../../../../../lib/admin/photo-actions";
import { PhotoField } from "../../../../../components/admin/photo-field";
import { DISH_TAGS, LANGUAGES, dishPriceText, photoUrl } from "../../../../../lib/guest-menu.mjs";
import { photoBase } from "../../../../../lib/supabase/server";

export const metadata: Metadata = { title: "Edit menu" };

type Params = Promise<{ account: string; menu: string }>;
type Search = Promise<{ copied?: string; moved?: string }>;
type Dish = {
  id: string; category_id: string; name: string; detail: string; price: number | null; veg: boolean | null; is_special: boolean;
  image_path: string | null; image_alt: string; updated_at: string; options: unknown; tags: string[]; translations: unknown;
};
type Category = { id: string; name: string; translations: unknown };

/** One-tap category names offered under "New category"; names already on the menu are left out. */
const CATEGORY_IDEAS = ["Starters", "Soups", "Main course", "Biryani", "Breads", "Rice", "Desserts", "Drinks"];
const THEME_NAMES = { classic: "Classic", christmas: "Christmas", indian: "Indian special", diwali: "Diwali" } as const;
const stamp = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value));
const obj = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const str = (value: unknown) => typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);

export default async function MenuEditorPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ account: accountId, menu: menuId }, { copied, moved }] = await Promise.all([params, searchParams]);
  const { db, user, account } = await requireAccount(accountId);
  if (!isUuid(menuId)) notFound();
  const menuResult = await db.from("menus")
    .select("id, outlet_id, slug, kind, theme, title, subtitle, intro, settings, starts_on, ends_on, shown_from, shown_until, translations, published_version_id, updated_at")
    .eq("id", menuId).eq("account_id", account.id).is("deleted_at", null).maybeSingle();
  if (menuResult.error) throw new Error(`Could not load the menu: ${menuResult.error.message}`);
  const menu = menuResult.data;
  if (!menu) notFound();
  const outlet = account.outlets.find(o => o.id === menu.outlet_id);
  if (!outlet) notFound();

  const [categoriesResult, dishesResult, soldOutResult, versionsResult] = await Promise.all([
    db.from("categories").select("id, name, sort_order, updated_at, translations").eq("menu_id", menu.id).is("deleted_at", null).order("sort_order").order("name"),
    db.from("dishes").select("id, category_id, name, detail, price, veg, is_special, image_path, image_alt, updated_at, options, tags, translations, categories!inner(menu_id)")
      .eq("categories.menu_id", menu.id).is("deleted_at", null).order("sort_order").order("name"),
    db.from("sold_out").select("dish_id").eq("account_id", account.id),
    db.from("menu_versions").select("id, version, published_at").eq("menu_id", menu.id).order("version", { ascending: false }).limit(10),
  ]);
  for (const r of [categoriesResult, dishesResult, soldOutResult, versionsResult]) if (r.error) throw new Error(`Could not load the menu: ${r.error.message}`);
  const categories = categoriesResult.data!;
  const dishes = dishesResult.data! as Dish[];
  const soldOut = new Set(soldOutResult.data!.map(r => r.dish_id));
  const versions = versionsResult.data!;
  const live = versions.find(v => v.id === menu.published_version_id) ?? null;
  // Archiving a category or removing a dish also counts as a change, but those rows are
  // filtered out above; the updated_at of the remaining rows covers edits and additions.
  const lastChange = [menu.updated_at, ...categories.map(c => c.updated_at), ...dishes.map(d => d.updated_at)].sort().at(-1)!;
  const unpublished = !live || lastChange > live.published_at;
  const settings = obj(menu.settings);
  const offer = obj(settings.offer);
  const highlight = obj(settings.highlight);
  const offerDishes = new Set(Array.isArray(offer.dish_ids) ? offer.dish_ids.map(String) : []);
  const price = (dish: Dish) => dishPriceText({ price: dish.price, options: Array.isArray(dish.options) ? dish.options : [] }, outlet.currency);
  const photos = photoBase();
  const taken = new Set(categories.map(c => c.name.trim().toLowerCase()));
  const ideas = CATEGORY_IDEAS.filter(name => !taken.has(name.toLowerCase()));

  return <>
    <p className="admin-crumb"><Link href={`/admin/${account.id}/`}>← All menus</Link></p>
    <div className="admin-page-head admin-row">
      <h2 className="grow">{menu.title}</h2>
      {live ? <Pill tone="live">Live · v{live.version}</Pill> : <Pill>Draft</Pill>}
    </div>
    {copied && <Notice><p>This is a copy, saved as a draft. Check the dates and details, then publish when you're ready.</p></Notice>}
    <p className="admin-muted">
      {outlet.name} · {menu.kind === "event" ? "Event menu" : "Everyday menu"} ·{" "}
      {live ? <a href={`/${outlet.slug}/${menu.slug}/`} target="_blank" rel="noreferrer">/{outlet.slug}/{menu.slug}/ ↗</a> : `/${outlet.slug}/${menu.slug}/ (not published yet)`}
    </p>

    <div className="admin-editor"><div className="admin-editor-main">
    {/* ---- Dishes ---- */}
    {categories.length === 0
      ? <Notice><p><strong>Start by adding a category</strong>, such as Starters or Biryani. Then add its dishes one at a time, or paste a whole menu under "Add many dishes at once".</p></Notice>
      : <p className="admin-muted">Changes stay a draft until you press Publish. Sold-out marks are the exception: guests see them at once.</p>}
    {categories.map((category, index) => {
      const own = dishes.filter(d => d.category_id === category.id);
      return <details key={category.id} className="admin-category" open>
        <summary><h3>{category.name}</h3><span className="admin-muted">{own.length} {own.length === 1 ? "dish" : "dishes"}</span></summary>
        <div className="admin-category-body">
          {own.length === 0 && <p className="admin-muted">No dishes here yet. Add the first one below.</p>}
          {own.map((dish, dishIndex) => {
            const isSoldOut = soldOut.has(dish.id);
            return <div key={dish.id} id={`dish-${dish.id}`} className={"admin-dish" + (isSoldOut ? " is-sold-out" : "")}>
              <div className="admin-dish-head">
                {dish.image_path && photoUrl(dish.image_path, photos)
                  ? <img className="admin-thumb" src={photoUrl(dish.image_path, photos)} alt="" />
                  : <span className="admin-thumb-empty" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M4 16h16M6 16a6 6 0 0 1 12 0M12 9V7.5" /></svg></span>}
                <div className="admin-dish-name">
                  <strong>{dish.veg !== null && <span className={"admin-diet" + (dish.veg ? "" : " nonveg")} aria-label={dish.veg ? "Vegetarian" : "Non-vegetarian"} role="img" />}{dish.name}{dish.is_special && " ★"}{moved === dish.id && <> <Pill tone="live">Moved here</Pill></>}</strong>
                  <span>{price(dish) || "No price"}{dish.tags.length > 0 && ` · ${dish.tags.map(t => DISH_TAGS[t as keyof typeof DISH_TAGS]).join(", ")}`}{isSoldOut && " · sold out"}</span>
                </div>
                <ActionForm action={setSoldOut.bind(null, account.id, dish.id)} className="admin-inline">
                  <input type="hidden" name="sold_out" value={isSoldOut ? "no" : "yes"} />
                  <Submit className="admin-sold" pendingText="…" pressed={isSoldOut} label={`${dish.name} sold out`}>
                    {isSoldOut ? "Sold out" : "Available"}
                  </Submit>
                </ActionForm>
              </div>
              <details className="admin-dish-edit">
                <summary><span className="admin-when-closed">Edit<span className="admin-sr"> {dish.name}</span></span><span className="admin-when-open" aria-hidden="true">Close</span></summary>
                <ActionForm action={updateDish.bind(null, account.id, menu.id, dish.id)}>
                  <DishFields dish={dish} categories={categories} kind={menu.kind} />
                  <Submit>Save dish</Submit>
                </ActionForm>
                <h4 style={{ margin: "16px 0 6px", fontSize: 15 }}>Photo</h4>
                <PhotoField action={uploadDishPhoto.bind(null, account.id, menu.id, dish.id)} dishName={dish.name}
                  currentUrl={photoUrl(dish.image_path, photos)} currentAlt={dish.image_alt} />
                {dish.image_path && <ActionForm action={removeDishPhoto.bind(null, account.id, menu.id, dish.id)} className="admin-inline" confirm={`Remove the photo of ${dish.name}?`}>
                  <Submit className="admin-button secondary small" pendingText="Removing…">Remove photo</Submit>
                </ActionForm>}
                <div className="admin-actions" style={{ marginTop: 10 }}>
                  <ActionForm action={moveDish.bind(null, account.id, menu.id, dish.id)} className="admin-inline" quiet>
                    <button className="admin-icon-button" name="direction" value="up" disabled={dishIndex === 0} aria-label={`Move ${dish.name} up`}>↑</button>
                    <button className="admin-icon-button" name="direction" value="down" disabled={dishIndex === own.length - 1} aria-label={`Move ${dish.name} down`}>↓</button>
                  </ActionForm>
                  <ActionForm action={deleteDish.bind(null, account.id, menu.id, dish.id)} className="admin-inline" confirm={`Remove ${dish.name} from this menu?`}>
                    <Submit className="admin-button danger small" pendingText="Removing…">Remove dish</Submit>
                  </ActionForm>
                </div>
              </details>
            </div>;
          })}
          <details className="admin-add-dish">
            <summary>Add a dish to {category.name}</summary>
            <ActionForm action={addDish.bind(null, account.id, menu.id, category.id)} resetOnSuccess>
              <DishFields kind={menu.kind} />
              <Submit pendingText="Adding…">Add dish</Submit>
            </ActionForm>
          </details>
          <details className="admin-category-options">
            <summary>Rename, move or remove {category.name}</summary>
            <ActionForm action={renameCategory.bind(null, account.id, menu.id, category.id)}>
              <Field label="Category name"><input name="name" defaultValue={category.name} required maxLength={60} /></Field>
              <TranslationFields value={category.translations} fields={[{ name: "name", label: "Name", max: 60 }]} />
              <Submit>Save name</Submit>
            </ActionForm>
            <div className="admin-actions" style={{ marginTop: 10 }}>
              <ActionForm action={moveCategory.bind(null, account.id, menu.id, category.id)} className="admin-inline" quiet>
                <button className="admin-icon-button" name="direction" value="up" disabled={index === 0} aria-label={`Move ${category.name} up`}>↑</button>
                <button className="admin-icon-button" name="direction" value="down" disabled={index === categories.length - 1} aria-label={`Move ${category.name} down`}>↓</button>
              </ActionForm>
              <ActionForm action={archiveCategory.bind(null, account.id, menu.id, category.id)} className="admin-inline" confirm={`Remove the ${category.name} category and its dishes from this menu?`}>
                <Submit className="admin-button danger small" pendingText="Removing…">Remove category</Submit>
              </ActionForm>
            </div>
          </details>
        </div>
      </details>;
    })}
    <div className="admin-card">
      <ActionForm action={addCategory.bind(null, account.id, menu.id)} resetOnSuccess>
        <Field label="New category" hint="A heading on the menu, with its own dishes"><input name="name" required maxLength={60} /></Field>
        <Submit pendingText="Adding…">Add category</Submit>
      </ActionForm>
      {ideas.length > 0 && <ActionForm action={addCategory.bind(null, account.id, menu.id)} className="admin-ideas">
        <span className="admin-muted" id="category-ideas">Or tap one to add it:</span>
        {ideas.map(name => <button key={name} className="admin-chip" name="name" value={name} aria-describedby="category-ideas">{name}</button>)}
      </ActionForm>}
    </div>

    <section className="admin-tools" aria-labelledby="menu-tools">
    <h2 id="menu-tools" className="admin-tools-title">Menu tools</h2>
    {/* ---- Many dishes at once ---- */}
    <details className="admin-tool">
      <summary><h3>Add many dishes at once</h3></summary>
      <p className="admin-muted">Quickest when the menu is already typed out or in a spreadsheet. Type or paste one dish per line as <strong>Name | Price | Type | Description</strong>. A line ending in a colon, such as <strong>Starters:</strong>, starts a category. You can also copy the cells straight from a spreadsheet in that column order.</p>
      <pre className="admin-example">{"Starters:\nGobi 65 | 150 | veg | Crisp cauliflower\nChicken 65 | 190 | non-veg\nBiryani:\nChicken Biryani | Half 180 / Full 320 | non-veg\nEgg Biryani | 160 | egg"}</pre>
      <ActionForm action={bulkAddDishes.bind(null, account.id, menu.id)} resetOnSuccess>
        <Field label="Dishes" hint="Type is veg, non-veg, egg or blank. Price can be blank, a number, or sizes such as Half 180 / Full 320.">
          <textarea name="dishes" rows={8} required spellCheck={false} />
        </Field>
        {categories.length > 0 && <Field label="Dishes before the first heading go into">
          <select name="category" defaultValue={categories[0].id}>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </Field>}
        <Submit pendingText="Adding…">Add dishes</Submit>
      </ActionForm>
    </details>

    {/* ---- Menu details ---- */}
    <details className="admin-tool">
      <summary><h3>Menu details</h3></summary>
      <ActionForm action={updateMenu.bind(null, account.id, menu.id)}>
        <Field label="Title"><input name="title" defaultValue={menu.title} required maxLength={120} /></Field>
        <Field label="Subtitle"><input name="subtitle" defaultValue={menu.subtitle} maxLength={160} /></Field>
        <Field label="Introduction"><textarea name="intro" defaultValue={menu.intro} maxLength={600} rows={3} /></Field>
        <div className="admin-grid three">
          <Field label="Look"><select name="theme" defaultValue={menu.theme}>
            {Object.entries(THEME_NAMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></Field>
          <Field label="Shown from" hint="Optional"><input type="date" name="starts_on" defaultValue={menu.starts_on ?? ""} /></Field>
          <Field label="Shown until" hint="Optional"><input type="date" name="ends_on" defaultValue={menu.ends_on ?? ""} /></Field>
        </div>
        <div className="admin-grid two">
          <Field label="Daily from" hint="Optional, for breakfast or dinner menus. Blank: all day."><input type="time" name="shown_from" defaultValue={menu.shown_from?.slice(0, 5) ?? ""} /></Field>
          <Field label="Daily until" hint="Can be past midnight, for example 18:00 to 01:00."><input type="time" name="shown_until" defaultValue={menu.shown_until?.slice(0, 5) ?? ""} /></Field>
        </div>
        <p className="admin-muted" style={{ marginTop: -6 }}>Dates and daily times decide when the menu appears on the venue's menu list. Its own link and QR codes keep working.</p>
        <Field label="Web address" hint={live && !user.isStaff ? "Fixed once published, so links and QR codes keep working." : "Lowercase letters, numbers and hyphens."}>
          <input name="slug" defaultValue={menu.slug} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" readOnly={Boolean(live) && !user.isStaff} autoCapitalize="off" />
        </Field>
        {menu.kind === "event" ? <>
          <h3 style={{ margin: "8px 0 10px" }}>Event details</h3>
          <div className="admin-grid two">
            <Field label="Small heading" hint="For example: Christmas Eve buffet"><input name="eyebrow" defaultValue={str(settings.eyebrow)} maxLength={80} /></Field>
            <Field label="Occasion" hint="For example: 24 December, 7 pm onwards"><input name="occasion" defaultValue={str(settings.occasion)} maxLength={120} /></Field>
          </div>
          <Field label="Prices" hint='One per line, as "Who | Price". For example: Adults | ₹1,499'>
            <textarea name="pricing" defaultValue={formatPricing(settings.pricing)} rows={3} />
          </Field>
          <div className="admin-grid two">
            <Field label="Highlight title" hint="Leave blank for no highlight"><input name="highlight_title" defaultValue={str(highlight.title)} maxLength={120} /></Field>
            <Field label="Highlight label"><input name="highlight_label" defaultValue={str(highlight.label)} maxLength={60} /></Field>
          </div>
          <Field label="Highlight description"><textarea name="highlight_description" defaultValue={str(highlight.description)} maxLength={300} rows={2} /></Field>
          <Field label="Closing note"><textarea name="note" defaultValue={str(settings.note)} maxLength={300} rows={2} /></Field>
        </> : <>
          <h3 style={{ margin: "8px 0 10px" }}>Today's offer</h3>
          <p className="admin-muted">Leave the title blank for no offer. Ticked dishes show the regular total crossed out.</p>
          <div className="admin-grid two">
            <Field label="Offer title"><input name="offer_title" defaultValue={str(offer.title)} maxLength={120} /></Field>
            <Field label="Offer price (₹)"><input name="offer_price" inputMode="decimal" defaultValue={str(offer.price)} /></Field>
          </div>
          <Field label="Offer description"><input name="offer_description" defaultValue={str(offer.description)} maxLength={300} /></Field>
          <Field label="Terms"><input name="offer_terms" defaultValue={str(offer.terms)} maxLength={200} /></Field>
          {dishes.length > 0 && <fieldset style={{ border: 0, padding: 0, margin: "0 0 14px" }}>
            <legend className="admin-field" style={{ marginBottom: 6 }}>Dishes in the offer</legend>
            {dishes.map(d => <label key={d.id} className="admin-check"><input type="checkbox" name="offer_dish" value={d.id} defaultChecked={offerDishes.has(d.id)} /> {d.name}</label>)}
          </fieldset>}
        </>}
        <TranslationFields value={menu.translations} fields={[
          { name: "title", label: "Title", max: 120 }, { name: "subtitle", label: "Subtitle", max: 160 },
          { name: "intro", label: "Introduction", max: 600, long: true },
        ]} />
        <Submit>Save details</Submit>
      </ActionForm>
    </details>

    {/* ---- Copy ---- */}
    <details className="admin-tool">
      <summary><h3>Copy this menu</h3></summary>
      <p className="admin-muted">Makes a draft copy with all categories, dishes, photos and translations, for next year's festival or another venue. Dates are left blank.</p>
      <ActionForm action={copyMenu.bind(null, account.id, menu.id)}>
        <Field label="Title of the copy"><input name="title" defaultValue={`${menu.title} (copy)`} required maxLength={120} /></Field>
        {account.outlets.length > 1
          ? <Field label="Venue"><select name="outlet" defaultValue={outlet.id}>{account.outlets.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>
          : <input type="hidden" name="outlet" value={outlet.id} />}
        <Field label="Web address" hint="Optional. Made from the title if blank."><input name="slug" maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" autoCapitalize="off" /></Field>
        <Submit pendingText="Copying…">Make a copy</Submit>
      </ActionForm>
    </details>

    {/* ---- History ---- */}
    <details className="admin-tool">
      <summary><h3>Published versions</h3></summary>
      {versions.length === 0 ? <p className="admin-muted">Not published yet.</p> : <ul className="admin-list">
        {versions.map(v => <li key={v.id} className="admin-row">
          <span className="grow">Version {v.version} · {stamp(v.published_at)}</span>
          {v.id === menu.published_version_id ? <Pill tone="live">Live</Pill>
            : <ActionForm action={makeVersionLive.bind(null, account.id, menu.id, v.id)} className="admin-inline" confirm={`Show guests version ${v.version} again?`}>
                <Submit className="admin-button secondary small" pendingText="Switching…">Make live</Submit>
              </ActionForm>}
        </li>)}
      </ul>}
      <div className="admin-actions" style={{ marginTop: 16 }}>
        {live && <ActionForm action={unpublishMenu.bind(null, account.id, menu.id)} className="admin-inline" confirm="Hide this menu from guests? QR codes for it will show the venue's other menus.">
          <Submit className="admin-button secondary small" pendingText="Hiding…">Hide from guests</Submit>
        </ActionForm>}
        <ActionForm action={deleteMenu.bind(null, account.id, menu.id)} className="admin-inline" confirm="Delete this menu? Guests will no longer see it.">
          <Submit className="admin-button danger small" pendingText="Deleting…">Delete menu</Submit>
        </ActionForm>
      </div>
    </details>
    </section>
    </div>
    <aside className="admin-editor-side" aria-label="Publish">
    {/* ---- Publish ---- */}
    <div className="admin-sticky-publish" id="publish">
      <ActionForm action={publishMenu.bind(null, account.id, menu.id)}>
        <div className="admin-publish-row">
          <p>{unpublished
            ? <strong>Guests don't see your latest changes yet.</strong>
            : <>Guests see this menu as it is now.</>}</p>
          <Link className="admin-button secondary small" href={`/admin/preview/${menu.id}/`}>Preview</Link>
          <Submit className="admin-button publish small" pendingText="Publishing…">Publish</Submit>
        </div>
      </ActionForm>
    </div>

    </aside>
    </div>
  </>;
}

/** The dish form. The everyday fields come first; sizes, labels and translations stay folded until needed. */
function DishFields({ dish, categories, kind }: { dish?: Dish; categories?: Category[]; kind: string }) {
  const tags = new Set(dish?.tags ?? []);
  return <>
    <Field label="Dish name"><input name="name" defaultValue={dish?.name} required maxLength={80} data-refocus={dish ? undefined : ""} /></Field>
    <div className="admin-grid two always">
      <Field label="Price (₹)" hint={kind === "event" ? "Blank if it's in the set price" : undefined}><input name="price" inputMode="decimal" defaultValue={dish?.price ?? ""} /></Field>
      <Field label="Food type"><select name="veg" defaultValue={dish?.veg === true ? "veg" : dish?.veg === false ? "nonveg" : ""}>
        <option value="veg">Veg</option><option value="nonveg">Non-veg</option><option value="">Not stated</option>
      </select></Field>
    </div>
    <Field label="Description" hint="Optional, one line"><input name="detail" defaultValue={dish?.detail} maxLength={240} /></Field>
    <label className="admin-check"><input type="checkbox" name="is_special" defaultChecked={dish?.is_special} /> Today's special</label>
    {categories && categories.length > 1 && <Field label="Category" hint="Choose another category to move this dish there.">
      <select name="category" defaultValue={dish?.category_id}>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
    </Field>}
    <details className="admin-subsection" open={Boolean(dish && Array.isArray(dish.options) && dish.options.length)}>
      <summary>Sizes with their own prices</summary>
      <Field label="Sizes" hint='One per line as "Size | Price", for example Half | 180 and Full | 320. When filled, these replace the single price.'>
        <textarea name="options" rows={3} defaultValue={formatOptions(dish?.options)} spellCheck={false} />
      </Field>
    </details>
    <details className="admin-subsection">
      <summary>Labels{tags.size ? ` (${tags.size})` : ": spicy, vegan, contains nuts…"}</summary>
      <fieldset className="admin-tags">
        <legend className="admin-sr">Labels</legend>
        {Object.entries(DISH_TAGS).map(([value, label]) => <label key={value} className="admin-check"><input type="checkbox" name="tags" value={value} defaultChecked={tags.has(value)} /> {label}</label>)}
      </fieldset>
    </details>
    <TranslationFields value={dish?.translations} fields={[{ name: "name", label: "Name", max: 80 }, { name: "detail", label: "Description", max: 240 }]} />
  </>;
}

/** Optional Tamil, Malayalam and Hindi versions of a few fields, folded away until needed. */
function TranslationFields({ value, fields }: { value: unknown; fields: { name: string; label: string; max: number; long?: boolean }[] }) {
  const saved = obj(value);
  const filled = LANGUAGES.filter(l => Object.values(obj(saved[l.code])).some(Boolean)).length;
  return <details className="admin-subsection">
    <summary>Translations{filled ? ` (${filled} of ${LANGUAGES.length})` : ""}</summary>
    <p className="admin-muted">Optional. Guests choose a language on the menu; anything left blank shows in English.</p>
    {LANGUAGES.map(language => {
      const entry = obj(saved[language.code]);
      return <div key={language.code} className="admin-translation" lang={language.code}>
        <h4>{language.english} · {language.name}</h4>
        {fields.map(field => <Field key={field.name} label={`${field.label} in ${language.english}`}>
          {field.long
            ? <textarea name={`${field.name}_${language.code}`} defaultValue={str(entry[field.name])} maxLength={field.max} rows={2} />
            : <input name={`${field.name}_${language.code}`} defaultValue={str(entry[field.name])} maxLength={field.max} />}
        </Field>)}
      </div>;
    })}
  </details>;
}
