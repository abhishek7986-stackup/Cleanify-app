import { createCustomerClient } from "./server";
import { activeGateway } from "./gateway";
import type { AppService, MyBooking, SavedAddress } from "./types";

export async function listAppServices(): Promise<AppService[]> {
  const sb = await createCustomerClient();
  const { data } = await sb.from("app_services").select("*").eq("is_listed", true).order("sort_order");
  return (data ?? []) as AppService[];
}

export async function getAppService(key: string): Promise<AppService | null> {
  const sb = await createCustomerClient();
  const { data } = await sb.from("app_services").select("*").eq("service_key", key).eq("is_listed", true).maybeSingle();
  return (data as AppService | null) ?? null;
}

export async function myBookings(id?: string): Promise<MyBooking[]> {
  const sb = await createCustomerClient();
  const { data } = await sb.rpc("app_my_bookings", { p_booking_id: id ?? null });
  return (data ?? []) as MyBooking[];
}

export async function savedAddresses(): Promise<SavedAddress[]> {
  const sb = await createCustomerClient();
  const { data } = await sb
    .from("customer_addresses")
    .select("id, label, address_line, landmark, lat, lng")
    .order("last_used_at", { ascending: false, nullsFirst: false });
  return (data ?? []) as SavedAddress[];
}

export async function bookingSettings() {
  const sb = await createCustomerClient();
  const { data } = await sb
    .from("app_settings")
    .select("key, value")
    .in("key", ["booking.support_phone", "booking.google_review_url", "booking.referral"]);
  const get = (k: string) => (data ?? []).find((r) => r.key === k)?.value;
  return {
    supportPhone: (get("booking.support_phone") as string) || "",
    googleReviewUrl: (get("booking.google_review_url") as string) || "",
    referral: (get("booking.referral") as { enabled: boolean; friend_discount: number; reward_amount: number }) ?? null,
    onlinePayment: Boolean(activeGateway()),
  };
}

/** "From ₹799": the smallest order the service takes. */
export function fromPrice(s: AppService): number {
  let sum = 0;
  for (const i of s.pricing.items) {
    const q = i.per_litres ? 1 : Math.max(i.min, 0);
    sum += q * i.price;
  }
  return Math.max(sum, s.pricing.min_charge || 0, Math.min(...s.pricing.items.map((i) => i.price)));
}

export function istToday() {
  return new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
}
