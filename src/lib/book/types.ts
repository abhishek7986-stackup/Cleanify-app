export type Customer = { id: string; phone: string; name: string | null; referral_code: string | null };

export type PriceItem = {
  key: string;
  label: string;
  unit: string;
  price: number;
  min: number;
  max: number;
  step?: number;
  default?: number;
  /** Tanks only: price is per started block of this many litres. */
  per_litres?: number | null;
};

export type Pricing = { min_charge: number; items: PriceItem[] };

export type AppService = {
  service_key: string;
  title: string;
  tagline: string;
  includes: string;
  sort_order: number;
  is_listed: boolean;
  bookable_from: string | null;
  duration_min: number;
  pricing: Pricing;
};

export type Tank = {
  capacity_litres: number;
  tank_type: "synthetic" | "concrete";
  location_on_site: "overhead" | "underground" | "ground";
  tank_mounting?: "stand" | "terrace";
};

export type Answers = {
  qty: Record<string, number>;
  tanks?: Tank[];
  roof_access?: "stairs" | "ladder" | "lift";
  mounting?: "rooftop" | "ground" | "carport";
};

export type QuoteLine = { key: string; label: string; unit: string; qty: number; price: number; amount: number };

export type Quote = {
  lines: QuoteLine[];
  subtotal: number;
  min_charge: number;
  charge: number;
  discount: number;
  total: number;
  code: { ok: boolean; kind?: "offer" | "referral"; code?: string; discount: number; message: string | null };
};

export type FreeSlot = { day: string; slot_key: string; label: string; starts_at: string; free: number };

export type SavedAddress = {
  id: string;
  label: string;
  address_line: string;
  landmark: string | null;
  lat: number;
  lng: number;
};

export type JobStatus =
  | "DRAFT" | "ASSIGNED" | "CHECKED_IN" | "EN_ROUTE" | "ON_SITE" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "NO_SHOW";

export type MyBooking = {
  id: string;
  booking_number: string;
  service_key: string;
  title: string;
  lines: QuoteLine[];
  slot_date: string;
  slot_label: string | null;
  starts_at: string;
  address: { address_line: string; landmark: string | null; lat: number; lng: number };
  subtotal: number;
  discount: number;
  total: number;
  code_used: string | null;
  pay_mode: "online" | "after";
  pay_status: "unpaid" | "paid" | "refunded";
  paid_at: string | null;
  job_status: JobStatus;
  payment_marked: boolean;
  crew_name: string | null;
  crew_phone: string | null;
  completed_at: string | null;
  rating: number | null;
  rating_comment: string | null;
  created_at: string;
};
