import { requireRole } from "@/lib/data/session";
import { AppShell } from "@/components/AppShell";
import { officeNav } from "@/lib/nav";
import { istDate, formatIstTime } from "@/lib/domain/checkin-policy";
import { rupees, shortDate } from "@/lib/domain/payments";
import Link from "next/link";
import { AppTabs } from "./AppTabs";
import { AssignCrew } from "./AssignCrew";
import { bookingOf, officeDb, type AppJobRow } from "./data";

export const metadata = { title: "App bookings" };
export const dynamic = "force-dynamic";

const SELECT =
  "id, job_number, status, scheduled_start, site_address, quoted_amount, assigned_supervisor_id, unit:units(code, name), client:clients(name, phone), service:services(name), booking:bookings(booking_number, pay_status, pay_mode, total)";

export default async function AppBookingsPage() {
  const profile = await requireRole("sales_rep");
  const db = await officeDb();
  const today = istDate();
  const [newRes, upRes, supRes] = await Promise.all([
    db.from("jobs").select(SELECT).eq("source", "app").eq("status", "DRAFT").gte("service_date", today).order("scheduled_start"),
    db
      .from("jobs")
      .select(SELECT)
      .eq("source", "app")
      .not("status", "in", "(DRAFT,CANCELLED,NO_SHOW)")
      .gte("service_date", today)
      .order("scheduled_start")
      .limit(50),
    db.rpc("supervisor_units"),
  ]);
  const unassigned = (newRes.data ?? []) as unknown as AppJobRow[];
  const upcoming = (upRes.data ?? []) as unknown as AppJobRow[];
  const supervisors = (supRes.data ?? []) as { id: string; full_name: string; unit_id: string | null }[];
  const supName = new Map(supervisors.map((s) => [s.id, s.full_name]));

  return (
    <AppShell profile={profile} title="App bookings" nav={officeNav(profile)}>
      <div className="space-y-4">
        <AppTabs active="bookings" />

        <section>
          <h2 className="section-label pb-2">Needs a crew ({unassigned.length})</h2>
          {unassigned.length === 0 ? (
            <p className="sheet -mx-4 px-4 py-5 text-slate-600">Every app booking has a crew.</p>
          ) : (
            <ul className="sheet -mx-4 divide-y divide-brand-950/[0.07]">
              {unassigned.map((j) => (
                <li key={j.id} className="px-4 py-4">
                  <JobLine j={j} />
                  <AssignCrew jobId={j.id} supervisors={supervisors} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="section-label pb-2">Coming up, crew assigned</h2>
          {upcoming.length === 0 ? (
            <p className="sheet -mx-4 px-4 py-5 text-slate-600">None yet.</p>
          ) : (
            <ul className="sheet -mx-4 divide-y divide-brand-950/[0.07]">
              {upcoming.map((j) => (
                <li key={j.id} className="px-4 py-3.5">
                  <JobLine j={j} crew={j.assigned_supervisor_id ? supName.get(j.assigned_supervisor_id) ?? "Assigned" : null} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}

function JobLine({ j, crew }: { j: AppJobRow; crew?: string | null }) {
  const b = bookingOf(j);
  return (
    <Link href={`/sales/jobs/${j.id}`} className="block active:bg-slate-50">
      <p className="text-sm font-medium tabular-nums text-slate-500">
        {shortDate(istDateOf(j.scheduled_start))}, {formatIstTime(j.scheduled_start)} · {j.service?.name} · {j.unit?.code ?? "no unit"}
      </p>
      <p className="font-semibold text-slate-900">
        {j.client?.name} <span className="font-normal text-slate-500">· {j.client?.phone}</span>
      </p>
      <p className="truncate text-sm text-slate-600">{j.site_address}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm">
        <span className="font-semibold tabular-nums text-slate-900">{rupees(b?.total ?? j.quoted_amount)}</span>
        <span className={`flex items-center gap-1.5 font-medium ${b?.pay_status === "paid" ? "text-ok-700" : "text-slate-600"}`}>
          <span className={`size-2 rounded-full ${b?.pay_status === "paid" ? "bg-ok-600" : "bg-slate-400"}`} aria-hidden />
          {b?.pay_status === "paid" ? "Paid online" : "Pay after service"}
        </span>
        <span className="text-slate-500">{b?.booking_number}</span>
        {crew ? <span className="text-slate-700">Crew: {crew}</span> : null}
      </p>
    </Link>
  );
}

function istDateOf(iso: string) {
  return new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
}
