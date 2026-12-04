/**
 * The customer app shares this Next.js server with Cleanify Operations but
 * keeps its own session cookie, so a phone (or an office laptop) can be signed
 * in to both without one session replacing the other.
 */
export const CUSTOMER_COOKIE = "sb-cleanify-customer";
export const BOOK_BASE = "/book";

/** Customers are Supabase users with a made-up email no mail is sent to. */
export const CUSTOMER_EMAIL_DOMAIN = process.env.CUSTOMER_EMAIL_DOMAIN || "customer.cleanify.invalid";

export function customerEmail(phoneE164: string) {
  return `${phoneE164.replace(/\D/g, "")}@${CUSTOMER_EMAIL_DOMAIN}`;
}

/** +91 and ten digits starting 6–9, or null. */
export function normaliseIndianMobile(input: string): string | null {
  let d = input.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? `+91${d}` : null;
}
