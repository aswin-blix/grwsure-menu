import "server-only";
import { appendFile } from "node:fs/promises";

// Sends the 6-digit codes guests use to check their mobile number for an offer
// (supabase/migrations/20261217000000_phone_codes.sql makes, limits and checks them).
//
// Off until a service is chosen: SMS_PROVIDER is unset, so no code is offered and staff confirm
// numbers at the counter as before. The owner chose (6 December 2026) to pick the service later.
// To add it: write its sender below from the service's own documentation, set SMS_PROVIDER and
// its key in Vercel, and try it with a real phone (see DEPLOY.md, "Text-message codes").
//
// "file" is for local testing only: it appends each message to SMS_LOG_FILE, and is refused
// on Vercel so a real site can never "send" codes nobody receives.

export type SmsSender = (phone: string, message: string) => Promise<void>;

export function smsSender(): SmsSender | null {
  switch (process.env.SMS_PROVIDER) {
    case "file": {
      const file = process.env.SMS_LOG_FILE;
      if (!file || process.env.VERCEL) return null;
      return async (phone, message) => { await appendFile(file, JSON.stringify({ phone, message, at: Date.now() }) + "\n"); };
    }
    // case "2factor": / case "msg91": / case "twilio": the chosen service goes here.
    default:
      return null;
  }
}

/** The message text. Kept short: one SMS, the code first so phones can offer to fill it in. */
export function codeMessage(code: string, venue: string): string {
  return `${code} is your code to confirm your number at ${venue}. It expires in 10 minutes. GRWSURE`;
}
