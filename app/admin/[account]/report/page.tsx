import type { Metadata } from "next";
import { Notice } from "../../../../components/admin/shell";
import { monthStart } from "../../../../lib/admin-fields.mjs";
import { planAllows, requireAccount } from "../../../../lib/admin/auth";

export const metadata: Metadata = { title: "Monthly report" };

type Params = Promise<{ account: string }>;
type Search = Promise<{ month?: string }>;

const monthName = (iso: string) => new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

export default async function ReportPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ account: accountId }, { month }] = await Promise.all([params, searchParams]);
  const { db, user, account } = await requireAccount(accountId);
  if (!planAllows(account, "monthly_report") && !user.isStaff) {
    return <Notice><p>The monthly top-dishes report is part of the Premium plan. Ask the GRWSURE team to change your plan.</p></Notice>;
  }
  const now = new Date();
  const thisMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;
  const start = monthStart(month) ?? thisMonth;
  const end = new Date(Date.UTC(Number(start.slice(0, 4)), Number(start.slice(5, 7)), 1)).toISOString();
  const [report, feedback] = await Promise.all([
    db.rpc("monthly_dish_report", { p_account: account.id, p_month: start }),
    db.from("feedback").select("rating").eq("account_id", account.id).eq("is_hidden", false).gte("created_at", start).lt("created_at", end),
  ]);
  if (report.error) throw new Error(`Could not build the report: ${report.error.message}`);
  if (feedback.error) throw new Error(`Could not build the report: ${feedback.error.message}`);
  const average = feedback.data.length ? feedback.data.reduce((s, r) => s + r.rating, 0) / feedback.data.length : null;

  return <>
    <form className="admin-row" style={{ marginBottom: 16 }}>
      <label className="admin-field grow" style={{ margin: 0 }}>Month<input type="month" name="month" defaultValue={start.slice(0, 7)} max={thisMonth.slice(0, 7)} /></label>
      <button className="admin-button secondary" type="submit" style={{ alignSelf: "end" }}>Show</button>
    </form>
    <h2>{monthName(start)}</h2>
    <div className="admin-stat">
      <div><strong>{feedback.data.length}</strong><span>reviews</span></div>
      <div><strong>{average === null ? "–" : average.toFixed(1)}</strong><span>average stars</span></div>
      <div><strong>{report.data.length}</strong><span>dishes rated</span></div>
    </div>
    {report.data.length === 0 ? <p className="admin-empty">No dish ratings this month.</p> : <div className="admin-card" style={{ overflowX: "auto" }}>
      <table className="admin-table">
        <caption className="sr-only">Dishes by average rating, {monthName(start)}</caption>
        <thead><tr><th scope="col">#</th><th scope="col">Dish</th><th scope="col" className="num">Stars</th><th scope="col" className="num">Ratings</th></tr></thead>
        <tbody>{report.data.map((row, i) => <tr key={row.dish_id}>
          <td>{i + 1}</td><td>{row.dish_name}</td><td className="num">{Number(row.average).toFixed(1)}</td><td className="num">{row.ratings}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    <p className="admin-muted">Hidden reviews are left out. Use your browser's print option to save this page as a PDF.</p>
  </>;
}
