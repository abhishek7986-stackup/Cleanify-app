import { requireRole } from "@/lib/data/session";
import { AppShell } from "@/components/AppShell";
import { officeNav } from "@/lib/nav";
import { istDate } from "@/lib/domain/checkin-policy";
import { AppTabs } from "../AppTabs";
import { officeDb } from "../data";
import { CapacityGrid, type Cell } from "./CapacityGrid";
import { UnitSettings } from "./UnitSettings";

export const metadata = { title: "App capacity" };
export const dynamic = "force-dynamic";

export default async function CapacityPage() {
  const profile = await requireRole("sales_rep");
  const db = await officeDb();
  const today = istDate();
  const [unitsRes, gridRes, supRes, svcRes] = await Promise.all([
    db.from("units").select("id, code, name, slot_capacity").eq("is_active", true).order("sort_order"),
    db.rpc("app_capacity_grid", { p_from: today, p_days: 14 }),
    db.rpc("supervisor_units"),
    db.from("unit_services").select("unit_id, service_key, priority"),
  ]);
  const units = (unitsRes.data ?? []) as { id: string; code: string; name: string; slot_capacity: number }[];
  const cells = (gridRes.data ?? []) as Cell[];
  const supervisors = (supRes.data ?? []) as { id: string; full_name: string; unit_id: string | null }[];
  const unitServices = (svcRes.data ?? []) as { unit_id: string; service_key: string; priority: number }[];

  return (
    <AppShell profile={profile} title="App capacity" nav={officeNav(profile)}>
      <div className="space-y-4">
        <AppTabs active="capacity" />
        <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-600">
          How many jobs each unit can take in each 2-hour slot. Customers only see slots with room. Tap a number to change
          that day; set 0 to close a slot. Office jobs count too once their supervisor is in a unit.
        </p>
        {units.map((u) => (
          <section key={u.id}>
            <h2 className="section-label pb-2">{u.name}</h2>
            <UnitSettings
              unit={u}
              services={unitServices.filter((s) => s.unit_id === u.id).map((s) => s.service_key)}
              supervisors={supervisors}
            />
            <CapacityGrid unitId={u.id} cells={cells.filter((c) => c.unit_id === u.id)} />
          </section>
        ))}
      </div>
    </AppShell>
  );
}
