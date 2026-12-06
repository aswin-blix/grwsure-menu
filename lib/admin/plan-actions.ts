"use server";
import { refresh } from "next/cache";
import { authoriseStaff } from "./auth";
import { attempt, check, checked, lines, money, slug, text, whole, type ActionState } from "./form";
import { invalidateOutlets } from "./invalidate";
import { AdminError } from "./auth";

function planFields(form: FormData) {
  const monthly = money(form, "monthly_price", "the monthly price");
  if (monthly === null) throw new AdminError("Please enter the monthly price.");
  return {
    name: text(form, "name", { required: true, label: "the plan name", max: 60 }),
    description: text(form, "description", { max: 200, label: "the description" }),
    monthly_price: monthly,
    setup_fee: money(form, "setup_fee", "the setup fee") ?? 0,
    annual_months_charged: whole(form, "annual_months_charged", "months charged for a year", { min: 1, max: 12 }),
    features: lines(form, "features"),
    excluded: lines(form, "excluded"),
    max_outlets: String(form.get("max_outlets") ?? "").trim() ? whole(form, "max_outlets", "the venue limit", { min: 1, max: 1000 }) : null,
    allows_feedback: checked(form, "allows_feedback"),
    allows_guest_list: checked(form, "allows_guest_list"),
    allows_monthly_report: checked(form, "allows_monthly_report"),
    allows_ordering: checked(form, "allows_ordering"),
    allows_discounts: checked(form, "allows_discounts"),
    team_changes_per_month: whole(form, "team_changes_per_month", "team changes a month", { max: 1000 }),
    whatsapp_messages_per_month: whole(form, "whatsapp_messages_per_month", "WhatsApp messages a month", { max: 1_000_000 }),
    whatsapp_broadcasts_per_month: whole(form, "whatsapp_broadcasts_per_month", "broadcasts a month", { max: 100 }),
    is_featured: checked(form, "is_featured"),
    is_placeholder: checked(form, "is_placeholder"),
    is_active: checked(form, "is_active"),
    sort_order: whole(form, "sort_order", "the order", { max: 1000 }),
  };
}

export async function updatePlan(planId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const { db } = await authoriseStaff();
    check(await db.from("plans").update(planFields(form)).eq("id", planId));
    // Feature switches change what guests of every venue on this plan can do.
    const { data } = check(await db.from("outlets").select("slug, accounts!inner(plan_id)").eq("accounts.plan_id", planId));
    invalidateOutlets(data.map(o => o.slug));
    refresh();
    return "Plan saved.";
  });
}

export async function createPlan(_state: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    const { db } = await authoriseStaff();
    const code = slug(text(form, "code", { required: true, label: "a short code", max: 30 }), "the code");
    const name = text(form, "name", { required: true, label: "the plan name", max: 60 });
    const monthly = money(form, "monthly_price", "the monthly price");
    if (monthly === null) throw new AdminError("Please enter the monthly price.");
    check(await db.from("plans").insert({ code, name, monthly_price: monthly, is_active: false, sort_order: 100 }));
    refresh();
    return `Added ${name}. It stays hidden until you tick "Offered to customers".`;
  });
}
