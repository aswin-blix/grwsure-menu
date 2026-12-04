"use server";
import { createHmac } from "node:crypto";
import { revalidateTag } from "next/cache";
import { headers } from "next/headers";
import { consentText, normalisePhone } from "./guest-menu.mjs";
import { tags } from "./menu-data";
import { serviceClient } from "./supabase/server";

export type FeedbackInput = {
  outlet: string; menu: string; table: string | null;
  rating: number; comment: string; dishRatings: { dishId: string; rating: number }[];
  name: string; phone: string; consent: boolean;
};
export type FeedbackResult =
  | { ok: true; demo: boolean; googleReviewUrl: string | null; optOutPath: string | null }
  | { ok: false; error: string };

const messages: Record<string, string> = {
  "54000": "Thank you, we already have your feedback. Please try again in an hour.",
  "42501": "Feedback isn't available for this restaurant.",
  "P0002": "We couldn't find this restaurant.",
  "23514": "Please check the phone number.",
};

async function clientHash(): Promise<string> {
  const secret = process.env.FEEDBACK_HASH_SECRET;
  if (!secret || secret.length < 32) throw new Error("FEEDBACK_HASH_SECRET must be set to at least 32 characters. See .env.example.");
  const h = await headers();
  const address = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return createHmac("sha256", secret).update(address).digest("hex");
}

export async function submitFeedback(input: FeedbackInput): Promise<FeedbackResult> {
  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false, error: "Please choose a star rating." };
  const comment = String(input.comment ?? "").trim();
  if (comment.length > 1000) return { ok: false, error: "Please keep your comment under 1,000 characters." };
  const rawPhone = String(input.phone ?? "").trim();
  const phone = rawPhone ? normalisePhone(rawPhone) : null;
  if (rawPhone && !phone) return { ok: false, error: "Please enter a valid mobile number, for example 98765 43210." };
  if (phone && input.consent !== true) return { ok: false, error: "Please tick the box to agree before leaving your number." };
  const dishRatings = (Array.isArray(input.dishRatings) ? input.dishRatings : []).slice(0, 50)
    .filter(r => typeof r?.dishId === "string" && Number.isInteger(r.rating) && r.rating >= 1 && r.rating <= 5)
    .map(r => ({ dish_id: r.dishId, rating: r.rating }));

  const db = serviceClient();
  const outlet = await db.from("outlets").select("slug, name, is_demo, google_review_url")
    .eq("slug", String(input.outlet)).is("deleted_at", null).maybeSingle();
  if (outlet.error) return { ok: false, error: "Something went wrong. Please try again." };
  if (!outlet.data) return { ok: false, error: messages.P0002 };
  // The demo restaurant shows the full journey but never stores what visitors type.
  if (outlet.data.is_demo) return { ok: true, demo: true, googleReviewUrl: null, optOutPath: null };

  const { data, error } = await db.rpc("submit_feedback", {
    p_outlet_slug: outlet.data.slug,
    p_menu_slug: String(input.menu ?? ""),
    p_qr_code: input.table ? String(input.table).slice(0, 16) : "",
    p_rating: rating,
    p_comment: comment,
    p_dish_ratings: dishRatings,
    p_contact_name: phone ? String(input.name ?? "").trim().slice(0, 80) : "",
    p_contact_phone: phone ?? "",
    p_consent_text: phone ? consentText(outlet.data.name) : "",
    p_client_hash: await clientHash(),
  });
  if (error) return { ok: false, error: messages[error.code] ?? "Something went wrong. Please try again." };
  revalidateTag(tags.ratings(outlet.data.slug), "max");
  const token = (data as { opt_out_token?: string | null } | null)?.opt_out_token ?? null;
  return { ok: true, demo: false, googleReviewUrl: outlet.data.google_review_url, optOutPath: token ? `/optout/${token}/` : null };
}
