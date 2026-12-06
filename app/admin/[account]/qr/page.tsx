import Link from "next/link";
import type { Metadata } from "next";
import { ActionForm, Submit } from "../../../../components/admin/action-form";
import { Field, Pill } from "../../../../components/admin/shell";
import { requireAccount, type AdminAccount } from "../../../../lib/admin/auth";
import { qrSvg, qrUrl, siteUrl } from "../../../../lib/admin/qr";
import { createQr, createTableCodes, setVenueSeats, updateQr } from "../../../../lib/admin/qr-actions";
import { byLabel } from "../../../../lib/admin-fields.mjs";

export const metadata: Metadata = { title: "QR codes" };

type Params = Promise<{ account: string }>;
type MenuOption = { id: string; outlet_id: string; title: string; published_version_id: string | null };

export default async function QrPage({ params }: { params: Params }) {
  const { account: accountId } = await params;
  const { db, account } = await requireAccount(accountId);
  const [links, menus, totals, base] = await Promise.all([
    db.from("qr_links").select("id, outlet_id, menu_id, code, label, is_active, is_table, seats").eq("account_id", account.id).order("label"),
    db.from("menus").select("id, outlet_id, title, published_version_id").eq("account_id", account.id).is("deleted_at", null).order("title"),
    db.rpc("qr_scan_totals", { p_account: account.id }),
    siteUrl(),
  ]);
  for (const r of [links, menus, totals]) if (r.error) throw new Error(`Could not load QR codes: ${r.error.message}`);
  const totalById = new Map(totals.data!.map(t => [t.qr_link_id, t]));
  links.data!.sort((a, b) => byLabel(a.label, b.label));
  const images = await Promise.all(links.data!.map(l => qrSvg(qrUrl(base, l.code))));

  return <>
    <p className="admin-lede">Print a code once; you can change where it leads at any time. Scans are counted per code. Give every table its own code, so each order shows its table.</p>
    <p className="admin-actions">
      {account.outlets.map(o => <Link key={o.id} className="admin-button secondary small" href={`/admin/${account.id}/qr/print/?venue=${o.id}`}>
        Print table cards{account.outlets.length > 1 ? `: ${o.name}` : ""}</Link>)}
    </p>
    <ul className="admin-list">
      {links.data!.map((link, index) => {
        const total = totalById.get(link.id);
        const outlet = account.outlets.find(o => o.id === link.outlet_id);
        return <li key={link.id} className="admin-card admin-qr">
          {/* Generated on the server from our own code and address; contains no user input. */}
          <div className="admin-qr-image" role="img" aria-label={`QR code for ${link.label || link.code}`} dangerouslySetInnerHTML={{ __html: images[index] }} />
          <div>
            <div className="admin-row">
              <h2 className="grow" style={{ margin: 0 }}>{link.label || link.code}</h2>
              {!link.is_active && <Pill tone="off">Switched off</Pill>}
              {link.is_active && !link.is_table && <Pill>Not a table</Pill>}
            </div>
            <p className="admin-muted" style={{ margin: "4px 0 10px" }}>
              {qrUrl(base, link.code)} · {link.is_table && link.seats ? `${link.seats} ${link.seats === 1 ? "seat" : "seats"} · ` : ""}{total?.total ?? 0} scans, {total?.last_30_days ?? 0} in the last 30 days
            </p>
            <p className="admin-actions">
              <a className="admin-button secondary small" href={`/admin/${account.id}/qr/${link.id}/png/`} download={`qr-${link.code}.png`}>Download PNG</a>
              <a className="admin-button secondary small" href={`/admin/${account.id}/qr/${link.id}/svg/`} download={`qr-${link.code}.svg`}>SVG for printers</a>
            </p>
            <details>
              <summary>Change label or destination</summary>
              <ActionForm action={updateQr.bind(null, account.id, link.id)}>
                <Field label="Label"><input name="label" defaultValue={link.label} required maxLength={60} /></Field>
                <Destination account={account} menus={menus.data!} outletId={outlet?.id} menuId={link.menu_id} />
                <label className="admin-check"><input type="checkbox" name="is_active" defaultChecked={link.is_active} /> Code works (untick to switch it off)</label>
                <label className="admin-check"><input type="checkbox" name="is_table" defaultChecked={link.is_table} /> This code is on a table (shown on the table board)</label>
                <SeatsField value={link.seats} />
                <Submit>Save</Submit>
              </ActionForm>
            </details>
          </div>
        </li>;
      })}
    </ul>
    <section className="admin-card" aria-labelledby="table-codes">
      <h2 id="table-codes">Add table codes</h2>
      <p className="admin-muted">One code for each table in one go, for example Table 1 to Table 20. Names the venue already has are skipped. Then print the table cards.</p>
      <ActionForm action={createTableCodes.bind(null, account.id)}>
        <div className="admin-grid three">
          <Field label="Name" hint="Followed by the number"><input name="prefix" defaultValue="Table" required maxLength={50} /></Field>
          <Field label="From"><input name="from" type="number" min={0} defaultValue={1} required /></Field>
          <Field label="To"><input name="to" type="number" min={0} defaultValue={10} required /></Field>
        </div>
        <Destination account={account} menus={menus.data!} />
        <SeatsField label="Seats at each table" />
        <Submit pendingText="Creating…">Create table codes</Submit>
      </ActionForm>
      <h3 style={{ margin: "22px 0 4px" }}>Seats at every table</h3>
      <p className="admin-muted">The same number for all table codes of a venue. The table board compares it with the guests a table has; change a single table under its code.</p>
      <ActionForm action={setVenueSeats.bind(null, account.id)}>
        <div className="admin-grid two">
          <Field label="Venue">
            <select name="outlet" required>{account.outlets.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
          </Field>
          <SeatsField />
        </div>
        <Submit className="admin-button secondary" pendingText="Saving…">Set seats</Submit>
      </ActionForm>
    </section>
    <section className="admin-card" aria-labelledby="new-qr">
      <h2 id="new-qr">New QR code</h2>
      <p className="admin-muted">One code per table lets feedback show which table it came from.</p>
      <ActionForm action={createQr.bind(null, account.id)} resetOnSuccess>
        <Field label="Label" hint="For example: Table 4, Entrance, Room service"><input name="label" required maxLength={60} /></Field>
        <Destination account={account} menus={menus.data!} />
        <label className="admin-check"><input type="checkbox" name="is_table" defaultChecked /> This code is on a table (shown on the table board)</label>
        <SeatsField />
        <Submit pendingText="Creating…">Create QR code</Submit>
      </ActionForm>
    </section>
  </>;
}

/** Seats at a table: optional, 1 to 50. */
function SeatsField({ value, label = "Seats" }: { value?: number | null; label?: string }) {
  return <Field label={label} hint="Optional. Blank: not said">
    <input name="seats" type="number" inputMode="numeric" min={1} max={50} defaultValue={value ?? ""} placeholder="4" />
  </Field>;
}

/** Venue and menu in one list: "Venue: all menus" or "Venue: a menu". */
function Destination({ account, menus, outletId, menuId }: { account: AdminAccount; menus: MenuOption[]; outletId?: string; menuId?: string | null }) {
  const current = outletId ? `${outletId}:${menuId ?? ""}` : undefined;
  return <Field label="Opens" hint="Drafts can be chosen; guests see them after you publish.">
    <select name="destination" defaultValue={current} required>
      {account.outlets.map(o => <optgroup key={o.id} label={o.name}>
        <option value={`${o.id}:`}>{o.name}: list of menus</option>
        {menus.filter(m => m.outlet_id === o.id).map(m => <option key={m.id} value={`${o.id}:${m.id}`}>{m.title}{m.published_version_id ? "" : " (draft)"}</option>)}
      </optgroup>)}
    </select>
  </Field>;
}
