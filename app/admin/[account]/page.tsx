import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Submit } from "../../../components/admin/action-form";
import { Pill } from "../../../components/admin/shell";
import { requireAccount } from "../../../lib/admin/auth";
import { clearSoldOut } from "../../../lib/admin/menu-actions";

export const metadata: Metadata = { title: "Menus" };

type Params = Promise<{ account: string }>;

const when = (value: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(value));
const day = (value: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(value));

export default async function AccountPage({ params }: { params: Params }) {
  const { account: accountId } = await params;
  const { db, account } = await requireAccount(accountId);
  const [menus, soldOut] = await Promise.all([
    db.from("menus").select("id, outlet_id, slug, kind, title, starts_on, ends_on, published_version_id")
      .eq("account_id", account.id).is("deleted_at", null).order("kind", { ascending: false }).order("title"),
    db.from("sold_out").select("dish_id", { count: "exact", head: true }).eq("account_id", account.id),
  ]);
  if (menus.error) throw new Error(`Could not load menus: ${menus.error.message}`);
  const versionIds = menus.data.map(m => m.published_version_id).filter((v): v is string => Boolean(v));
  const versions = versionIds.length
    ? await db.from("menu_versions").select("id, version, published_at").in("id", versionIds)
    : { data: [], error: null };
  if (versions.error) throw new Error(`Could not load menu versions: ${versions.error.message}`);
  const versionById = new Map(versions.data.map(v => [v.id, v]));

  return <>
    {(soldOut.count ?? 0) > 0 && <div className="admin-notice admin-row">
      <p className="grow">{soldOut.count} {soldOut.count === 1 ? "dish is" : "dishes are"} marked sold out.</p>
      <ActionForm action={clearSoldOut.bind(null, account.id)} className="admin-inline" confirm="Make every dish available again?">
        <Submit className="admin-button secondary small" pendingText="Clearing…">Make all available</Submit>
      </ActionForm>
    </div>}
    {account.outlets.length === 0 && <p className="admin-empty">No venue yet. The GRWSURE team adds venues from Settings.</p>}
    {account.outlets.map(outlet => {
      const outletMenus = menus.data.filter(m => m.outlet_id === outlet.id);
      return <section key={outlet.id} className="admin-card" aria-labelledby={`outlet-${outlet.id}`}>
        <div className="admin-row">
          <div className="grow">
            <h2 id={`outlet-${outlet.id}`} style={{ marginBottom: 2 }}>{outlet.name}</h2>
            <p className="admin-muted" style={{ margin: 0 }}>
              Guests: <a href={`/${outlet.slug}/`} target="_blank" rel="noreferrer">/{outlet.slug}/ ↗</a>
              {outlet.is_demo && " · demo"}
            </p>
          </div>
          <Link className="admin-button secondary small" href={`/admin/${account.id}/menus/new/?outlet=${outlet.id}`}>New menu</Link>
        </div>
        <ul className="admin-list" style={{ marginTop: 14 }}>
          {outletMenus.length === 0 && <li className="admin-muted">No menus yet.</li>}
          {outletMenus.map(menu => {
            const live = menu.published_version_id ? versionById.get(menu.published_version_id) : null;
            return <li key={menu.id}>
              <Link href={`/admin/${account.id}/menus/${menu.id}/`} className="admin-row" style={{ textDecoration: "none", border: "1px solid var(--rule)", borderRadius: 12, padding: "12px 14px", minHeight: 56 }}>
                <span className="grow">
                  <strong style={{ display: "block" }}>{menu.title}</strong>
                  <span className="admin-muted">
                    {menu.kind === "event" ? "Event" : "Everyday"} · /{outlet.slug}/{menu.slug}/
                    {(menu.starts_on || menu.ends_on) && ` · ${menu.starts_on ? day(menu.starts_on) : "…"} to ${menu.ends_on ? day(menu.ends_on) : "…"}`}
                  </span>
                </span>
                {live ? <Pill tone="live">Live · v{live.version}</Pill> : <Pill>Draft</Pill>}
                {live && <span className="admin-muted" style={{ fontSize: 12 }}>since {when(live.published_at)}</span>}
                <span aria-hidden="true">›</span>
              </Link>
            </li>;
          })}
        </ul>
      </section>;
    })}
  </>;
}
