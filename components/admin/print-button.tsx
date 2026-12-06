"use client";

/** Opens the browser's print dialog. */
export function PrintButton({ label = "Print" }: { label?: string }) {
  return <button type="button" className="admin-button" onClick={() => window.print()}>{label}</button>;
}
