import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Submit } from "../../../../components/admin/action-form";
import { Notice, Pill } from "../../../../components/admin/shell";
import { planAllows, requireAccount } from "../../../../lib/admin/auth";
import { setFeedbackHidden } from "../../../../lib/admin/guest-actions";

export const metadata: Metadata = { title: "Feedback" };

type Params = Promise<{ account: string }>;
type Search = Promise<{ page?: string }>;

const PAGE = 30;
const stamp = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value));
const stars = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

export default async function FeedbackPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ account: accountId }, { page: pageParam }] = await Promise.all([params, searchParams]);
  const { db, account } = await requireAccount(accountId);
  const page = Math.max(1, Math.min(1000, Number.parseInt(pageParam ?? "1", 10) || 1));
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const [list, recent] = await Promise.all([
    db.from("feedback")
      .select("id, rating, comment, is_hidden, created_at, menus(title), qr_links(label, code), feedback_dishes(rating, dishes(name))", { count: "exact" })
      .eq("account_id", account.id).order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1),
    db.from("feedback").select("rating").eq("account_id", account.id).eq("is_hidden", false).gte("created_at", since),
  ]);
  if (list.error) throw new Error(`Could not load feedback: ${list.error.message}`);
  if (recent.error) throw new Error(`Could not load feedback: ${recent.error.message}`);
  const average = recent.data.length ? recent.data.reduce((sum, r) => sum + r.rating, 0) / recent.data.length : null;
  const pages = Math.max(1, Math.ceil((list.count ?? 0) / PAGE));

  return <>
    {!planAllows(account, "feedback") && <Notice><p>Guest feedback is not part of this account's current plan, so guests don't see the form. Earlier feedback stays here.</p></Notice>}
    <div className="admin-stat">
      <div><strong>{recent.data.length}</strong><span>reviews in 30 days</span></div>
      <div><strong>{average === null ? "–" : average.toFixed(1)}</strong><span>average stars, 30 days</span></div>
      <div><strong>{list.count ?? 0}</strong><span>reviews in total</span></div>
    </div>
    <p className="admin-muted">Hiding a review keeps it here but leaves it out of the dish ratings guests see. Ratings show on a dish once it has at least 3.</p>
    {list.data.length === 0 && <p className="admin-empty">No feedback yet. Guests can leave it at the end of every menu.</p>}
    <ul className="admin-list">
      {list.data.map(f => <li key={f.id} className={"admin-card admin-feedback" + (f.is_hidden ? " is-hidden" : "")}>
        <div className="admin-row">
          <span className="admin-stars grow" aria-label={`${f.rating} out of 5 stars`}>{stars(f.rating)}</span>
          {f.is_hidden && <Pill tone="off">Hidden</Pill>}
          <span className="admin-muted">{stamp(f.created_at)}</span>
        </div>
        {f.comment && <p style={{ margin: "8px 0", color: "inherit" }}>{f.comment}</p>}
        <p className="admin-muted" style={{ margin: "4px 0" }}>
          {[f.menus?.title, f.qr_links ? (f.qr_links.label || f.qr_links.code) : null].filter(Boolean).join(" · ")}
        </p>
        {f.feedback_dishes.length > 0 && <p className="admin-muted" style={{ margin: "4px 0" }}>
          {f.feedback_dishes.map(d => `${d.dishes?.name ?? "Removed dish"} ${d.rating}★`).join(", ")}
        </p>}
        <ActionForm action={setFeedbackHidden.bind(null, account.id, f.id)} className="admin-inline">
          <input type="hidden" name="hidden" value={f.is_hidden ? "no" : "yes"} />
          <Submit className="admin-button secondary small" pendingText="…">{f.is_hidden ? "Show in ratings" : "Hide from ratings"}</Submit>
        </ActionForm>
      </li>)}
    </ul>
    {pages > 1 && <nav className="admin-actions" aria-label="Pages" style={{ marginTop: 16 }}>
      {page > 1 && <Link className="admin-button secondary small" href={`?page=${page - 1}`}>Newer</Link>}
      <span className="admin-muted">Page {page} of {pages}</span>
      {page < pages && <Link className="admin-button secondary small" href={`?page=${page + 1}`}>Older</Link>}
    </nav>}
  </>;
}
