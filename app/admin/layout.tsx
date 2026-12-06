import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./admin.css";

export const metadata: Metadata = {
  title: { default: "Admin | GRWSURE", template: "%s | GRWSURE admin" },
  robots: { index: false, follow: false },
  // Lets the admin be added to a phone's Home Screen (needed for notifications on iPhone).
  manifest: "/admin.webmanifest",
  appleWebApp: { capable: true, title: "GRWSURE Admin", statusBarStyle: "default" },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <div className="admin">{children}</div>;
}
