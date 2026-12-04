import type { Metadata } from "next";
import { ActionForm, Submit } from "../../../../components/admin/action-form";
import { Field, Pill } from "../../../../components/admin/shell";
import { requireAccount, type AdminAccount } from "../../../../lib/admin/auth";
import { qrSvg, qrUrl, siteUrl } from "../../../../lib/admin/qr";
import { createQr, updateQr } from "../../../../lib/admin/qr-actions";

export const metadata: Metadata = { title: "QR codes" };

type Params = Promise<{ account: string }>;
type MenuOption = { id: string; outlet_id: string; title: string; published_version_id: string | null };

export default async function QrPage({ params }: { params: Params }) {
  const { account: accountId } = await params;
  const { db, account } = await requireAccount(accountId);
  const [links, menus, totals, base] = await Promise.all([
    db.from("qr_links").select("id, outlet_id, menu_id, code, label, is_active").eq("account_id", account.id).order("label"),
    db.from("menus").select("id, outlet_id, title, published_version_id").eq("account_id", account.id).is("deleted_at", null).order("title"),
    db.rpc("qr_scan_totals", { p_account: account.id }),
    siteUrl(),
  ]);
  for (const r of [links, menus, totals]) if (r.error) throw new Error(`Could not load QR codes: ${r.error.message}`);
  const totalById = new Map(totals.data!.map(t => [t.qr_link_id, t]));
  const images = await Promise.all(links.data!.map(l => qrSvg(qrUrl(base, l.code))));

  return <>
    <p className="admin-lede">Print a code once; you can change where it leads at any time. Scans are counted per code.</p>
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
            </div>
            <p className="admin-muted" style={{ margin: "4px 0 10px" }}>
              {qrUrl(base, link.code)} · {total?.total ?? 0} scans, {total?.last_30_days ?? 0} in the last 30 days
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
                <Submit>Save</Submit>
              </ActionForm>
            </details>
          </div>
        </li>;
      })}
    </ul>
    <section className="admin-card" aria-labelledby="new-qr">
      <h2 id="new-qr">New QR code</h2>
      <p className="admin-muted">One code per table lets feedback show which table it came from.</p>
      <ActionForm action={createQr.bind(null, account.id)} resetOnSuccess>
        <Field label="Label" hint="For example: Table 4, Entrance, Room service"><input name="label" required maxLength={60} /></Field>
        <Destination account={account} menus={menus.data!} />
        <Submit pendingText="Creating…">Create QR code</Submit>
      </ActionForm>
    </section>
  </>;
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
