import { requireRole } from "@/lib/data/session";
import { ShiftTimes } from "@/components/ShiftTimes";
import { AppShell } from "@/components/AppShell";
import { officeNav } from "@/lib/nav";
import { InstallGate } from "@/components/InstallGate";
import { ApprovalsWaiting } from "@/components/ApprovalsWaiting";
import { getPendingApprovalCount } from "@/lib/data/approvals";
import { createClient } from "@/lib/supabase/server";
import { istDate } from "@/lib/domain/checkin-policy";
import { TeamNowLink } from "@/components/TeamNowLink";
import Link from "next/link";

export const metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function AdminDashboard() {
  const profile = await requireRole("admin");
  const today = istDate();
  const supabase = await createClient();

  const [jobsRes, rostersRes, health] = await Promise.all([
    supabase
      .from("jobs")
      .select("id, status, is_late, before_review, after_review")
      .eq("service_date", today),
    supabase
      .from("day_rosters")
      .select(
        "id, supervisor_id, submitted_at, checkin_status, approval_status, risk_score, start_odometer_km, end_odometer_km, checked_out_at",
      )
      .eq("roster_date", today),
    getSchedulerHealth(supabase),
  ]);
  const waiting = await getPendingApprovalCount();
  const { count: joinRequests } = await supabase
    .from("staff_applications")
    .select("id", { count: "exact", head: true })
    .eq("status", "PENDING");
  const { count: appToAssign } = await supabase
    .from("jobs")
    .select("id", { count: "exact", head: true })
    .eq("source" as never, "app")
    .eq("status", "DRAFT")
    .gte("service_date", today);

  const jobs = jobsRes.data ?? [];
  const rosters = rostersRes.data ?? [];
  const { lastTick, tickAgeMin, stale: schedulerStale } = health;

  return (
    <AppShell
      profile={profile}
      title="Dashboard"
      nav={officeNav(profile)}
    >
      <div className="space-y-4">
        <InstallGate audience="approver" />
        <ApprovalsWaiting count={waiting} />
        <Link href="/sales/app" className="sheet -mx-4 flex min-h-14 items-center justify-between gap-3 px-4 active:bg-slate-50">
          <span className="flex items-center gap-2.5 font-semibold text-slate-900">
            {appToAssign ? <span className="size-2.5 animate-pulse rounded-full bg-amber-500" aria-hidden /> : null}
            {appToAssign ? `New app bookings to assign: ${appToAssign}` : "Customer app: bookings, capacity, prices"}
          </span>
          <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m9 5 7 7-7 7" />
          </svg>
        </Link>
        <TeamNowLink />
        {schedulerStale ? (
          <div className="rounded-lg border border-danger-100 bg-danger-50 p-4">
            <p className="font-semibold text-danger-700">Scheduler is not running</p>
            <p className="mt-1 text-sm text-danger-600">
              {lastTick
                ? `Last tick was ${tickAgeMin} minutes ago.`
                : "It has never run."}{" "}
              No reminders or late alerts are being sent. Check pg_cron.
            </p>
          </div>
        ) : null}

        {joinRequests ? (
          <a
            href="/admin/users"
            className="flex items-center justify-between gap-3 rounded-lg border-2 border-warn-100 bg-warn-50 p-4"
          >
            <span>
              <span className="block font-semibold text-warn-700">
                {joinRequests} new staff waiting for approval
              </span>
              <span className="block text-sm text-warn-700">Check their documents in Users</span>
            </span>
            <span aria-hidden className="text-xl text-warn-700">→</span>
          </a>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <Tile label="Jobs today" value={jobs.length} />
          <Tile label="Completed" value={jobs.filter((j) => j.status === "COMPLETED").length} />
          <Tile
            label="Late"
            value={jobs.filter((j) => j.is_late).length}
            tone={jobs.some((j) => j.is_late) ? "danger" : "plain"}
          />
          <Tile
            label="Awaiting review"
            value={
              rosters.filter((r) => r.submitted_at && r.approval_status === "PENDING").length +
              jobs.filter((j) => j.before_review === "PENDING" || j.after_review === "PENDING").length
            }
          />
          <Tile
            label="Not checked in"
            value={rosters.filter((r) => !r.submitted_at).length}
          />
          <Tile
            label="Flagged check-ins"
            value={rosters.filter((r) => (r.risk_score ?? 0) > 0).length}
            tone={rosters.some((r) => (r.risk_score ?? 0) > 0) ? "warn" : "plain"}
          />
        </div>

        {/* Each supervisor's day: in, out, and the scooter km in between. */}
        <ShiftTimes date={today} />
      </div>
    </AppShell>
  );
}

/**
 * A scheduler that dies quietly is the worst failure mode in this system:
 * nobody is notified of anything and the app looks completely fine. So it is
 * surfaced on the first screen an admin sees, every day.
 */
async function getSchedulerHealth(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<{ lastTick: string | null; tickAgeMin: number | null; stale: boolean }> {
  const { data } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", "scheduler.last_tick")
    .maybeSingle();

  const lastTick = (data?.value as string | undefined) ?? null;
  const tickAgeMin = lastTick
    ? Math.round((Date.now() - new Date(lastTick).getTime()) / 60_000)
    : null;

  return { lastTick, tickAgeMin, stale: tickAgeMin === null || tickAgeMin > 5 };
}

function Tile({
  label,
  value,
  tone = "plain",
}: {
  label: string;
  value: number;
  tone?: "plain" | "danger" | "warn";
}) {
  const tones = {
    plain: "border-slate-200 bg-white text-slate-900",
    danger: "border-danger-100 bg-danger-50 text-danger-700",
    warn: "border-warn-100 bg-warn-50 text-warn-700",
  } as const;
  return (
    <div className={`rounded-lg border p-4 ${tones[tone]}`}>
      <p className="text-3xl font-bold tabular-nums">{value}</p>
      <p className="mt-1 text-sm opacity-80">{label}</p>
    </div>
  );
}
