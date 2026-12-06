import type { Metadata } from "next";
import Link from "next/link";
import { PrintButton } from "../../../../../components/admin/print-button";
import { requireAccount } from "../../../../../lib/admin/auth";
import { byLabel } from "../../../../../lib/admin-fields.mjs";
import { qrSvg, qrUrl, siteUrl } from "../../../../../lib/admin/qr";

export const metadata: Metadata = { title: "Table cards" };

type Params = Promise<{ account: string }>;
type Search = Promise<{ venue?: string }>;

// A sheet of table cards to print: each table's code, its name and how to use it. Six to an
// A4 page; the admin's menus and bars are hidden when printing (admin.css, @media print).
export default async function PrintTableCards({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ account: accountId }, { venue }] = await Promise.all([params, searchParams]);
  const { db, account } = await requireAccount(accountId);
  const outlet = account.outlets.find(o => o.id === venue) ?? account.outlets[0];
  if (!outlet) return <p className="admin-empty">This customer has no venue yet.</p>;
  const [{ data, error }, base] = await Promise.all([
    db.from("qr_links").select("id, code, label").eq("account_id", account.id).eq("outlet_id", outlet.id).eq("is_active", true).eq("is_table", true),
    siteUrl(),
  ]);
  if (error) throw new Error(`Could not load QR codes: ${error.message}`);
  const tables = data.sort((a, b) => byLabel(a.label, b.label));
  const images = await Promise.all(tables.map(t => qrSvg(qrUrl(base, t.code))));

  return <>
    <div className="admin-print-hide">
      <p className="admin-lede">Table cards for {outlet.name}: {tables.length} {tables.length === 1 ? "table" : "tables"}. Print on A4, cut along the lines, and put each card on its table.</p>
      <p className="admin-actions">
        {tables.length > 0 && <PrintButton />}
        <Link className="admin-button secondary" href={`/admin/${account.id}/qr/`}>Back to QR codes</Link>
      </p>
      {tables.length === 0 && <p className="admin-empty">No table codes yet. Create them under Add table codes.</p>}
    </div>
    <div className="admin-table-cards">
      {tables.map((t, i) => <article key={t.id} className="admin-table-card">
        <strong>{t.label || t.code}</strong>
        {/* Generated on the server from our own code and address; contains no user input. */}
        <div className="admin-table-card-qr" role="img" aria-label={`QR code for ${t.label || t.code}`} dangerouslySetInnerHTML={{ __html: images[i] }} />
        <span>Scan to see the menu and order</span>
        <small>{outlet.name}</small>
      </article>)}
    </div>
  </>;
}
