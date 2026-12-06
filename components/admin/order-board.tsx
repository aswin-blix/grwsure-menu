"use client";
import { useState, type ReactNode } from "react";

type Column = { key: "new" | "preparing" | "done"; label: string; count: number };

/**
 * The orders as three columns. Where there is room (about 720px) all three show side by
 * side; on a phone one shows at a time, chosen with the buttons above. The choice lives
 * here, so it survives the screen refreshing itself every few seconds.
 */
export function OrderBoard({ columns, children }: { columns: Column[]; children: ReactNode }) {
  const [shown, setShown] = useState<Column["key"]>("new");
  return <div className="admin-board-wrap">
    <div className="admin-board-switch" role="group" aria-label="Show orders">
      {columns.map(c => <button key={c.key} type="button" aria-pressed={shown === c.key} onClick={() => setShown(c.key)}>
        {c.label} <b>{c.count}</b>
      </button>)}
    </div>
    <div className="admin-board" data-shown={shown}>{children}</div>
  </div>;
}
