import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";

/**
 * A salted hash of the guest's network address, for rate limiting feedback and orders
 * without storing the address itself.
 */
export async function clientHash(): Promise<string> {
  const secret = process.env.FEEDBACK_HASH_SECRET;
  if (!secret || secret.length < 32) throw new Error("FEEDBACK_HASH_SECRET must be set to at least 32 characters. See .env.example.");
  const h = await headers();
  const address = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return createHmac("sha256", secret).update(address).digest("hex");
}
