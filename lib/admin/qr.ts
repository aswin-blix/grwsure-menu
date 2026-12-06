import "server-only";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { randomCode } from "../admin-fields.mjs";
import { AdminError } from "./auth";
import { check } from "./form";
import type { sessionClient } from "../supabase/session";

type Db = Awaited<ReturnType<typeof sessionClient>>;

/**
 * Adds a QR short code, retrying in the rare case a random code is already taken. A code is on
 * a table unless said otherwise; seats are optional.
 */
export async function insertQr(db: Db, accountId: string, outletId: string, menuId: string | null, label: string,
  { isTable = true, seats = null }: { isTable?: boolean; seats?: number | null } = {}) {
  for (let tries = 0; tries < 5; tries++) {
    const { error } = await db.from("qr_links").insert({ account_id: accountId, outlet_id: outletId, menu_id: menuId, code: randomCode(), label, is_table: isTable, seats });
    if (!error) return;
    if (error.code !== "23505") check({ error });
  }
  throw new AdminError("A QR code could not be created. Please try again.");
}

/**
 * The address printed in QR codes. Set SITE_URL in production so codes always carry the
 * public domain; without it (local development) the address of the current request is used.
 */
export async function siteUrl(): Promise<string> {
  const configured = process.env.SITE_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

export const qrUrl = (base: string, code: string) => `${base}/q/${code}/`;

const options = { errorCorrectionLevel: "M" as const, margin: 4, color: { dark: "#112e53", light: "#ffffff" } };

export function qrSvg(url: string): Promise<string> {
  return QRCode.toString(url, { ...options, type: "svg" });
}

export function qrPng(url: string): Promise<Buffer> {
  return QRCode.toBuffer(url, { ...options, width: 1200, type: "png" });
}
