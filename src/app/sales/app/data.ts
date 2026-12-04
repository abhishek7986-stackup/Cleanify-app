import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

/** The staff client without the hand-written table types (the booking tables are not in them). */
export async function officeDb(): Promise<SupabaseClient> {
  return (await createClient()) as unknown as SupabaseClient;
}

export type AppJobRow = {
  id: string;
  job_number: string;
  status: string;
  scheduled_start: string;
  site_address: string;
  quoted_amount: number | null;
  assigned_supervisor_id: string | null;
  unit: { code: string; name: string } | null;
  client: { name: string; phone: string | null } | null;
  service: { name: string } | null;
  booking: { booking_number: string; pay_status: string; pay_mode: string; total: number }[] | { booking_number: string; pay_status: string; pay_mode: string; total: number } | null;
};

export function bookingOf(r: AppJobRow) {
  return Array.isArray(r.booking) ? r.booking[0] ?? null : r.booking;
}
