"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import type { AppService, PriceItem } from "@/lib/book/types";

const field = "h-11 w-full rounded-lg bg-slate-50 px-2 text-base tabular-nums ring-2 ring-slate-200 outline-none focus:ring-brand-600";
const db = () => createClient() as unknown as SupabaseClient;

export function PriceForm({ service }: { service: AppService }) {
  const router = useRouter();
  const [items, setItems] = useState<PriceItem[]>(service.pricing.items);
  const [minCharge, setMinCharge] = useState(String(service.pricing.min_charge ?? 0));
  const [listed, setListed] = useState(service.is_listed);
  const [from, setFrom] = useState(service.bookable_from ?? "");
  const [tagline, setTagline] = useState(service.tagline);
  const [msg, setMsg] = useState<string | null>(null);
  const upd = (i: number, patch: Partial<PriceItem>) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <form
      className="sheet -mx-4 space-y-3 px-4 py-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const { error } = await db().rpc("set_app_service", {
          p_service_key: service.service_key,
          p_pricing: { min_charge: Number(minCharge) || 0, items },
          p_is_listed: listed,
          p_bookable_from: from || null,
          p_tagline: tagline,
        });
        setMsg(error ? error.message : "Saved");
        router.refresh();
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-slate-900">{service.title}</h3>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" className="size-5 accent-brand-950" checked={listed} onChange={(e) => setListed(e.target.checked)} />
          Shown in app
        </label>
      </div>
      {items.map((it, i) => (
        <div key={it.key} className="grid grid-cols-4 gap-2 text-sm">
          <label className="col-span-4 font-medium text-slate-700">{it.label} (per {it.unit}{it.per_litres ? `, per ${it.per_litres} L` : ""})</label>
          <label>₹ price<input className={field} inputMode="numeric" value={it.price} onChange={(e) => upd(i, { price: Number(e.target.value) || 0 })} /></label>
          <label>min<input className={field} inputMode="numeric" value={it.min} onChange={(e) => upd(i, { min: Number(e.target.value) || 0 })} /></label>
          <label>max<input className={field} inputMode="numeric" value={it.max} onChange={(e) => upd(i, { max: Number(e.target.value) || 0 })} /></label>
          <label>start at<input className={field} inputMode="numeric" value={it.default ?? it.min} onChange={(e) => upd(i, { default: Number(e.target.value) || 0 })} /></label>
        </div>
      ))}
      <div className="grid grid-cols-2 gap-2 text-sm">
        <label>Minimum charge ₹<input className={field} inputMode="numeric" value={minCharge} onChange={(e) => setMinCharge(e.target.value.replace(/\D/g, ""))} /></label>
        <label>Bookable from<input type="date" className={field} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      </div>
      <label className="block text-sm">Price line shown to customers<input className={field} value={tagline} onChange={(e) => setTagline(e.target.value)} /></label>
      <div className="flex items-center gap-3">
        <button className="min-h-12 rounded-lg border border-brand-950/15 px-5 font-semibold text-brand-950 active:bg-brand-50">Save {service.title}</button>
        {msg ? <span role="status" className="text-sm text-slate-600">{msg}</span> : null}
      </div>
    </form>
  );
}

export function SettingsForm({
  settings,
  office,
}: {
  settings: Record<string, unknown>;
  office: { id: string; full_name: string }[];
}) {
  const router = useRouter();
  const ref = (settings["booking.referral"] ?? {}) as { enabled?: boolean; friend_discount?: number; reward_amount?: number; reward_valid_days?: number };
  const [v, setV] = useState({
    support: String(settings["booking.support_phone"] ?? ""),
    review: String(settings["booking.google_review_url"] ?? ""),
    owner: String(settings["booking.owner_sales_rep_id"] ?? ""),
    lead: String(settings["booking.min_lead_minutes"] ?? 180),
    ahead: String(settings["booking.days_ahead"] ?? 14),
    refOn: ref.enabled ?? true,
    friend: String(ref.friend_discount ?? 100),
    reward: String(ref.reward_amount ?? 100),
  });
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <form
      className="sheet -mx-4 space-y-3 px-4 py-4 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        const pairs: [string, unknown][] = [
          ["booking.support_phone", v.support.trim()],
          ["booking.google_review_url", v.review.trim()],
          ["booking.owner_sales_rep_id", v.owner || null],
          ["booking.min_lead_minutes", Number(v.lead) || 180],
          ["booking.days_ahead", Number(v.ahead) || 14],
          ["booking.referral", { enabled: v.refOn, friend_discount: Number(v.friend) || 0, reward_amount: Number(v.reward) || 0, reward_valid_days: ref.reward_valid_days ?? 90 }],
        ];
        for (const [key, value] of pairs) {
          const { error } = await db().rpc("set_booking_setting", { p_key: key, p_value: value });
          if (error) return setMsg(error.message);
        }
        setMsg("Saved");
        router.refresh();
      }}
    >
      <h3 className="text-lg font-semibold text-slate-900">Booking settings</h3>
      <label className="block">Phone customers call<input className={field} value={v.support} onChange={(e) => setV({ ...v, support: e.target.value })} /></label>
      <label className="block">Google review link<input className={field} value={v.review} placeholder="https://g.page/r/…/review" onChange={(e) => setV({ ...v, review: e.target.value })} /></label>
      <label className="block">
        App bookings are filed under
        <select className={field} value={v.owner} onChange={(e) => setV({ ...v, owner: e.target.value })}>
          <option value="">First calling staff (default)</option>
          {office.map((o) => <option key={o.id} value={o.id}>{o.full_name}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label>Book at least (minutes ahead)<input className={field} inputMode="numeric" value={v.lead} onChange={(e) => setV({ ...v, lead: e.target.value })} /></label>
        <label>Book up to (days ahead)<input className={field} inputMode="numeric" value={v.ahead} onChange={(e) => setV({ ...v, ahead: e.target.value })} /></label>
      </div>
      <label className="flex min-h-11 items-center gap-2 font-medium">
        <input type="checkbox" className="size-5 accent-brand-950" checked={v.refOn} onChange={(e) => setV({ ...v, refOn: e.target.checked })} />
        Referral codes on
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label>Friend&apos;s discount ₹<input className={field} inputMode="numeric" value={v.friend} onChange={(e) => setV({ ...v, friend: e.target.value })} /></label>
        <label>Referrer&apos;s reward ₹<input className={field} inputMode="numeric" value={v.reward} onChange={(e) => setV({ ...v, reward: e.target.value })} /></label>
      </div>
      <div className="flex items-center gap-3">
        <button className="min-h-12 rounded-lg border border-brand-950/15 px-5 font-semibold text-brand-950 active:bg-brand-50">Save settings</button>
        {msg ? <span role="status" className="text-slate-600">{msg}</span> : null}
      </div>
    </form>
  );
}
