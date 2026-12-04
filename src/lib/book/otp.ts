import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * Phone + OTP sign-in for customers.
 *
 * Supabase's own phone sign-in needs an SMS provider configured in its
 * dashboard and is switched off on this project, and the SMS provider is not
 * chosen yet. So the code is issued and checked here, and only the delivery
 * is pluggable (OTP_PROVIDER). After a correct code the server opens a normal
 * Supabase session for the customer (see app/api/book/otp/verify).
 *
 *   OTP_PROVIDER=msg91     MSG91_AUTH_KEY, MSG91_TEMPLATE_ID (DLT-approved, variable "otp")
 *   OTP_PROVIDER=twilio    TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM
 *   OTP_PROVIDER=console   development only: the code is printed in the server log
 *   OTP_TEST_NUMBERS       "+919000000001:123456,…" fixed codes, nothing sent
 *                          (Play Store review account, automated tests)
 */

const TTL_MS = 5 * 60_000;
const RESEND_MS = 30_000;
const MAX_PER_HOUR = 5;
const MAX_PER_IP_HOUR = 20;
const MAX_ATTEMPTS = 5;

function pepper() {
  return process.env.OTP_PEPPER || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}

function hash(phone: string, code: string) {
  return createHash("sha256").update(`${phone}:${code}:${pepper()}`).digest("hex");
}

function testCode(phone: string): string | null {
  for (const pair of (process.env.OTP_TEST_NUMBERS ?? "").split(",")) {
    const [p, c] = pair.trim().split(":");
    if (p && c && p === phone) return c;
  }
  return null;
}

export class OtpError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export async function sendOtp(phone: string, ip: string | null) {
  const db = createAdminClient();
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();

  const { data: recent } = await db
    .from("customer_otps" as never)
    .select("created_at")
    .eq("phone", phone)
    .gte("created_at", hourAgo)
    .order("created_at", { ascending: false });
  const rows = (recent ?? []) as { created_at: string }[];
  if (rows.length >= MAX_PER_HOUR) throw new OtpError("Too many codes asked for. Try again in an hour.", 429);
  if (rows[0] && Date.now() - new Date(rows[0].created_at).getTime() < RESEND_MS) {
    throw new OtpError("Wait 30 seconds before asking for another code.", 429);
  }
  if (ip) {
    const { count } = await db
      .from("customer_otps" as never)
      .select("id", { count: "exact", head: true })
      .eq("ip", ip)
      .gte("created_at", hourAgo);
    if ((count ?? 0) >= MAX_PER_IP_HOUR) throw new OtpError("Too many codes from this network. Try again later.", 429);
  }

  const fixed = testCode(phone);
  const code = fixed ?? String(randomInt(0, 1_000_000)).padStart(6, "0");
  const { error } = await db.from("customer_otps" as never).insert({
    phone,
    code_hash: hash(phone, code),
    ip,
    expires_at: new Date(Date.now() + TTL_MS).toISOString(),
  } as never);
  if (error) throw new OtpError("Could not send the code. Try again.", 500);

  if (!fixed) await deliver(phone, code);
}

export async function checkOtp(phone: string, code: string) {
  const db = createAdminClient();
  const { data } = await db
    .from("customer_otps" as never)
    .select("id, code_hash, attempts, expires_at")
    .eq("phone", phone)
    .is("consumed_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = data as { id: string; code_hash: string; attempts: number; expires_at: string } | null;
  if (!row || new Date(row.expires_at).getTime() < Date.now()) {
    throw new OtpError("This code has expired. Ask for a new one.");
  }
  if (row.attempts >= MAX_ATTEMPTS) throw new OtpError("Too many wrong tries. Ask for a new code.", 429);

  const a = Buffer.from(hash(phone, code.trim()));
  const b = Buffer.from(row.code_hash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    await db.from("customer_otps" as never).update({ attempts: row.attempts + 1 } as never).eq("id", row.id);
    throw new OtpError("That code is not right. Check the SMS and try again.");
  }
  await db.from("customer_otps" as never).update({ consumed_at: new Date().toISOString() } as never).eq("id", row.id);
}

async function deliver(phone: string, code: string) {
  const provider = process.env.OTP_PROVIDER ?? (process.env.NODE_ENV === "production" ? "" : "console");
  const text = `${code} is your Cleanify sign-in code. It expires in 5 minutes. Do not share it.`;

  if (provider === "console") {
    if (process.env.NODE_ENV === "production") throw new OtpError("SMS sign-in is not set up yet.", 503);
    console.info(`[otp] ${phone} → ${code}`);
    return;
  }

  if (provider === "msg91") {
    const res = await fetch("https://control.msg91.com/api/v5/flow", {
      method: "POST",
      headers: { authkey: process.env.MSG91_AUTH_KEY ?? "", "content-type": "application/json" },
      body: JSON.stringify({
        template_id: process.env.MSG91_TEMPLATE_ID,
        short_url: "0",
        recipients: [{ mobiles: phone.replace("+", ""), otp: code }],
      }),
    });
    if (!res.ok) throw new OtpError("Could not send the SMS. Try again.", 502);
    return;
  }

  if (provider === "twilio") {
    const sid = process.env.TWILIO_ACCOUNT_SID ?? "";
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN ?? ""}`).toString("base64")}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: phone, From: process.env.TWILIO_FROM ?? "", Body: text }),
    });
    if (!res.ok) throw new OtpError("Could not send the SMS. Try again.", 502);
    return;
  }

  throw new OtpError("SMS sign-in is not set up yet.", 503);
}
