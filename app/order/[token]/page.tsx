import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import OrderStatusView from "../../../components/guest/order-status";
import { qrSvg, siteUrl } from "../../../lib/admin/qr";
import { getOrderStatus } from "../../../lib/order-action";
import "../../../components/guest/guest.css";

export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false } };

type Params = Promise<{ token: string }>;

// The guest's private link to one order. It keeps itself up to date while open.
export default function Page({ params }: { params: Params }) {
  return <Suspense fallback={<p className="guest-loading" role="status">Opening your order…</p>}>
    <Status params={params} />
  </Suspense>;
}

async function Status({ params }: { params: Params }) {
  const { token } = await params;
  const order = await getOrderStatus(token);
  if (!order) notFound();
  // Friends at the table scan this to order on the same bill (through the table's own code,
  // so the scan is counted and the menu is the one the table leads to).
  let invite: { url: string; svg: string } | undefined;
  if (order.party_token && order.party_open && order.table_code && order.status !== "cancelled") {
    const url = `${await siteUrl()}/q/${order.table_code}/?party=${order.party_token}`;
    invite = { url, svg: await qrSvg(url) };
  }
  return <OrderStatusView token={token} initial={order} invite={invite} />;
}
