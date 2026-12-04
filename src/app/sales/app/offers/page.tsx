import { requireRole } from "@/lib/data/session";
import { AppShell } from "@/components/AppShell";
import { officeNav } from "@/lib/nav";
import { rupees } from "@/lib/domain/payments";
import { AppTabs } from "../AppTabs";
import { officeDb } from "../data";
import { OfferForm, type Offer } from "./OfferForm";

export const metadata = { title: "App offers" };
export const dynamic = "force-dynamic";

export default async function OffersPage() {
  const profile = await requireRole("sales_rep");
  const db = await officeDb();
  const [offRes, usedRes] = await Promise.all([
    db.from("offers").select("*").is("owner_customer_id", null).order("created_at", { ascending: false }),
    db.from("bookings").select("code_used, code_kind").not("code_used", "is", null),
  ]);
  const offers = (offRes.data ?? []) as Offer[];
  const used = new Map<string, number>();
  let referrals = 0;
  for (const b of (usedRes.data ?? []) as { code_used: string; code_kind: string }[]) {
    if (b.code_kind === "referral") referrals++;
    else used.set(b.code_used, (used.get(b.code_used) ?? 0) + 1);
  }

  return (
    <AppShell profile={profile} title="App offers" nav={officeNav(profile)}>
      <div className="space-y-4">
        <AppTabs active="offers" />
        <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-600">
          Codes customers type at checkout. Every customer also has a referral code; {referrals} booking(s) used one so far.
          Referral amounts are under Prices.
        </p>
        <OfferForm />
        <section>
          <h2 className="section-label pb-2">Offer codes</h2>
          {offers.length === 0 ? (
            <p className="sheet -mx-4 px-4 py-4 text-slate-600">No offer codes yet.</p>
          ) : (
            <ul className="sheet -mx-4 divide-y divide-brand-950/[0.07]">
              {offers.map((o) => (
                <li key={o.code} className="px-4 py-3">
                  <OfferForm existing={o} />
                  <p className="mt-1 text-sm tabular-nums text-slate-600">
                    {o.kind === "percent" ? `${o.value}% off${o.max_discount ? `, up to ${rupees(o.max_discount)}` : ""}` : `${rupees(o.value)} off`}
                    {Number(o.min_order) > 0 ? ` · orders from ${rupees(o.min_order)}` : ""} · used {used.get(o.code) ?? 0}
                    {o.max_uses ? ` of ${o.max_uses}` : ""}
                    {o.valid_to ? ` · till ${o.valid_to}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
