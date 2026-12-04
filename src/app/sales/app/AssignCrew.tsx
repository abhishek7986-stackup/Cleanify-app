"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";

export function AssignCrew({
  jobId,
  supervisors,
}: {
  jobId: string;
  supervisors: { id: string; full_name: string; unit_id: string | null }[];
}) {
  const router = useRouter();
  const [sup, setSup] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="mt-3 flex gap-2">
      <select
        aria-label="Supervisor"
        className="min-h-12 flex-1 rounded-lg bg-slate-50 px-3 text-base ring-2 ring-slate-200"
        value={sup}
        onChange={(e) => setSup(e.target.value)}
      >
        <option value="">Choose supervisor…</option>
        {supervisors.map((s) => (
          <option key={s.id} value={s.id}>{s.full_name}</option>
        ))}
      </select>
      <button
        className="min-h-12 shrink-0 rounded-lg bg-brand-950 px-4 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
        disabled={!sup || busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          const db = createClient() as unknown as SupabaseClient;
          const { error } = await db.rpc("assign_job_supervisor", { p_job_id: jobId, p_supervisor_id: sup });
          setBusy(false);
          if (error) setErr(error.message);
          else router.refresh();
        }}
      >
        {busy ? "Assigning…" : "Assign"}
      </button>
      {err ? <p role="alert" className="text-sm text-danger-700">{err}</p> : null}
    </div>
  );
}
