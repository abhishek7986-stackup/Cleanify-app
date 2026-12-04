import { requireRole } from "@/lib/data/session";
import { AppShell } from "@/components/AppShell";
import { officeNav } from "@/lib/nav";
import { AppTabs } from "../AppTabs";
import { officeDb } from "../data";
import { PriceForm, SettingsForm } from "./PriceForms";
import type { AppService } from "@/lib/book/types";

export const metadata = { title: "App prices" };
export const dynamic = "force-dynamic";

export default async function PricesPage() {
  const profile = await requireRole("sales_rep");
  const db = await officeDb();
  const [svcRes, setRes, staffRes] = await Promise.all([
    db.from("app_services").select("*").order("sort_order"),
    db.from("app_settings").select("key, value").like("key", "booking.%"),
    db.from("staff_directory").select("id, full_name, role").in("role", ["sales_rep", "admin"]).order("full_name"),
  ]);
  const services = (svcRes.data ?? []) as AppService[];
  const settings = Object.fromEntries(((setRes.data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]));

  return (
    <AppShell profile={profile} title="App prices" nav={officeNav(profile)}>
      <div className="space-y-4">
        <AppTabs active="prices" />
        <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-600">
          What customers pay in the app. Changes apply to new bookings straight away; existing bookings keep their price.
        </p>
        {services.map((s) => (
          <PriceForm key={s.service_key} service={s} />
        ))}
        <SettingsForm settings={settings} office={(staffRes.data ?? []) as { id: string; full_name: string }[]} />
      </div>
    </AppShell>
  );
}
