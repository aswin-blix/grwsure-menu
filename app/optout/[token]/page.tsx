import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { publicClient } from "../../../lib/supabase/server";
import "../../../components/guest/guest.css";

export const metadata: Metadata = { title: "Remove my number", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Params = Promise<{ token: string }>;
type Search = Promise<{ done?: string }>;

async function removeNumber(formData: FormData) {
  "use server";
  const token = String(formData.get("token") ?? "");
  if (!UUID.test(token)) redirect(`/optout/${encodeURIComponent(token)}/?done=invalid`);
  const { data, error } = await publicClient().rpc("opt_out", { p_token: token });
  redirect(`/optout/${token}/?done=${error ? "error" : data ? "yes" : "invalid"}`);
}

export default function Page({ params, searchParams }: { params: Params; searchParams: Search }) {
  return <main className="guest outlet-menus optout"><Suspense fallback={null}><OptOut params={params} searchParams={searchParams} /></Suspense></main>;
}

async function OptOut({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ token }, { done }] = await Promise.all([params, searchParams]);
  if (done === "yes") return <><h1>Your number has been removed</h1><p>The restaurant will not contact you about offers or updates.</p></>;
  if (done === "error") return <><h1>Something went wrong</h1><p>Please try again in a moment.</p></>;
  if (done === "invalid" || !UUID.test(token)) return <><h1>This link is not valid</h1><p>Please ask the restaurant to remove your number.</p></>;
  return <>
    <h1>Remove my number</h1>
    <p>The restaurant will no longer contact you about offers or updates.</p>
    <form action={removeNumber}><input type="hidden" name="token" value={token} /><button className="guest-button" type="submit">Remove my number</button></form>
  </>;
}
