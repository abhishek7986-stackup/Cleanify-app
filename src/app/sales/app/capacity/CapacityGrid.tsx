"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

export type Cell = {
  unit_id: string;
  day: string;
  slot_key: string;
  label: string;
  capacity: number;
  booked: number;
  is_override: boolean;
};

export function CapacityGrid({ unitId, cells }: { unitId: string; cells: Cell[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const days = [...new Set(cells.map((c) => c.day))];
  const slots = [...new Map(cells.map((c) => [c.slot_key, c.label])).entries()];

  async function save(day: string, slot: string, value: string) {
    setEditing(null);
    const db = createClient() as unknown as SupabaseClient;
    const { error } = await db.rpc("set_unit_capacity", {
      p_unit_id: unitId,
      p_day: day,
      p_slot_key: slot,
      p_capacity: value === "" ? null : Math.max(0, Math.min(50, Number(value))),
    });
    if (error) setErr(error.message);
    router.refresh();
  }

  return (
    <div className="sheet -mx-4 overflow-x-auto">
      {err ? <p className="px-4 pt-2 text-sm text-danger-700">{err}</p> : null}
      <table className="w-full min-w-[34rem] text-sm tabular-nums">
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th className="px-3 py-2 font-semibold">Day</th>
            {slots.map(([k, label]) => (
              <th key={k} className="px-1 py-2 text-center font-semibold">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-brand-950/[0.07]">
          {days.map((d) => (
            <tr key={d}>
              <th scope="row" className="whitespace-nowrap px-3 py-1.5 text-left font-medium text-slate-700">
                {new Date(`${d}T00:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}
              </th>
              {slots.map(([k]) => {
                const c = cells.find((x) => x.day === d && x.slot_key === k);
                if (!c) return <td key={k} />;
                const id = `${d}-${k}`;
                const full = c.booked >= c.capacity;
                return (
                  <td key={k} className="px-1 py-1 text-center">
                    {editing === id ? (
                      <input
                        autoFocus
                        aria-label={`Capacity ${d} ${c.label}`}
                        inputMode="numeric"
                        defaultValue={c.capacity}
                        className="h-11 w-14 rounded-lg bg-slate-50 text-center ring-2 ring-brand-600"
                        onBlur={(e) => save(d, k, e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditing(id)}
                        aria-label={`${c.label} on ${d}: ${c.booked} booked of ${c.capacity}. Change`}
                        className={`h-11 w-full min-w-14 rounded-lg font-semibold ${
                          c.capacity === 0
                            ? "bg-slate-100 text-slate-400"
                            : full
                              ? "bg-danger-50 text-danger-700"
                              : c.booked
                                ? "bg-brand-50 text-brand-900"
                                : "text-slate-700"
                        } ${c.is_override ? "ring-1 ring-brand-700" : ""}`}
                      >
                        {c.capacity === 0 ? "closed" : `${c.booked}/${c.capacity}`}
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-3 py-2 text-xs text-slate-500">booked / places · outlined = changed for that day · clear the box to go back to the default</p>
    </div>
  );
}
