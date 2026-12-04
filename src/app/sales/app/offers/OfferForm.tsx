"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

export type Offer = {
  code: string;
  description: string;
  kind: "percent" | "flat";
  value: number;
  max_discount: number | null;
  min_order: number;
  valid_from: string | null;
  valid_to: string | null;
  max_uses: number | null;
  per_customer: number;
  first_booking_only: boolean;
  is_active: boolean;
};

const field = "h-11 w-full rounded-lg bg-slate-50 px-2 text-base ring-2 ring-slate-200 outline-none focus:ring-brand-600";

/** New offer, or (with `existing`) a switch to turn a code on or off. */
export function OfferForm({ existing }: { existing?: Offer }) {
  const router = useRouter();
  const [o, setO] = useState({
    code: "", description: "", kind: "flat", value: "", max_discount: "", min_order: "",
    valid_to: "", max_uses: "", first_booking_only: false,
  });
  const [msg, setMsg] = useState<string | null>(null);
  const save = async (payload: Record<string, unknown>) => {
    const { error } = await (createClient() as unknown as SupabaseClient).rpc("save_offer", { p: payload });
    setMsg(error ? error.message : "Saved");
    router.refresh();
  };

  if (existing) {
    return (
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold tracking-wider text-slate-900">{existing.code}</span>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="size-5 accent-brand-950"
            checked={existing.is_active}
            onChange={(e) => save({ ...existing, is_active: e.target.checked })}
          />
          Active
        </label>
      </div>
    );
  }

  return (
    <form
      className="sheet -mx-4 space-y-3 px-4 py-4 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        await save(o);
        setO({ ...o, code: "", value: "" });
      }}
    >
      <h3 className="text-lg font-semibold text-slate-900">New offer code</h3>
      <div className="grid grid-cols-2 gap-2">
        <label>Code<input className={`${field} uppercase`} value={o.code} onChange={(e) => setO({ ...o, code: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "") })} /></label>
        <label>
          Type
          <select className={field} value={o.kind} onChange={(e) => setO({ ...o, kind: e.target.value })}>
            <option value="flat">₹ off</option>
            <option value="percent">% off</option>
          </select>
        </label>
        <label>{o.kind === "flat" ? "₹ off" : "% off"}<input className={field} inputMode="numeric" value={o.value} onChange={(e) => setO({ ...o, value: e.target.value })} /></label>
        <label>Max ₹ off (for %)<input className={field} inputMode="numeric" value={o.max_discount} onChange={(e) => setO({ ...o, max_discount: e.target.value })} /></label>
        <label>Min order ₹<input className={field} inputMode="numeric" value={o.min_order} onChange={(e) => setO({ ...o, min_order: e.target.value })} /></label>
        <label>Total uses (blank = no limit)<input className={field} inputMode="numeric" value={o.max_uses} onChange={(e) => setO({ ...o, max_uses: e.target.value })} /></label>
        <label>Last day<input type="date" className={field} value={o.valid_to} onChange={(e) => setO({ ...o, valid_to: e.target.value })} /></label>
        <label className="flex items-end gap-2 pb-2 font-medium">
          <input type="checkbox" className="size-5 accent-brand-950" checked={o.first_booking_only} onChange={(e) => setO({ ...o, first_booking_only: e.target.checked })} />
          First booking only
        </label>
      </div>
      <label className="block">Message shown when applied (optional)<input className={field} value={o.description} onChange={(e) => setO({ ...o, description: e.target.value })} /></label>
      <div className="flex items-center gap-3">
        <button className="min-h-12 rounded-lg border border-brand-950/15 px-5 font-semibold text-brand-950 disabled:opacity-50" disabled={o.code.length < 3 || !o.value}>
          Add code
        </button>
        {msg ? <span role="status" className="text-slate-600">{msg}</span> : null}
      </div>
    </form>
  );
}
