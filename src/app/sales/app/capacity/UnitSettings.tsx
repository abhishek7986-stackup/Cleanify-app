"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

const NAMES: Record<string, string> = {
  water_tank_cleaning: "Tanks",
  sofa_shampoo: "Sofa",
  carpet_shampoo: "Carpet",
  interlock_cleaning: "Interlock",
  solar_panel_cleaning: "Solar",
  kitchen_cleaning: "Kitchen",
  fan_light_cleaning: "Fans and lights",
  bathroom_cleaning: "Bathroom",
};

export function UnitSettings({
  unit,
  services,
  supervisors,
}: {
  unit: { id: string; slot_capacity: number };
  services: string[];
  supervisors: { id: string; full_name: string; unit_id: string | null }[];
}) {
  const router = useRouter();
  const [cap, setCap] = useState(String(unit.slot_capacity));
  const db = () => createClient() as unknown as SupabaseClient;
  const members = supervisors.filter((s) => s.unit_id === unit.id);
  const others = supervisors.filter((s) => s.unit_id !== unit.id);

  return (
    <div className="sheet -mx-4 mb-2 space-y-3 px-4 py-3 text-sm">
      <p className="text-slate-600">Does: {services.map((k) => NAMES[k] ?? k).join(", ")}</p>
      <label className="flex items-center gap-3">
        <span className="text-slate-700">Jobs per slot on a normal day</span>
        <input
          inputMode="numeric"
          className="h-11 w-16 rounded-lg bg-slate-50 text-center text-base ring-2 ring-slate-200"
          value={cap}
          onChange={(e) => setCap(e.target.value.replace(/\D/g, ""))}
          onBlur={async () => {
            if (cap === String(unit.slot_capacity) || cap === "") return;
            await db().rpc("set_unit_default", { p_unit_id: unit.id, p_slot_capacity: Number(cap) });
            router.refresh();
          }}
          aria-label="Jobs per slot"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-slate-700">Supervisors:</span>
        {members.map((s) => (
          <button
            key={s.id}
            className="min-h-10 rounded-lg bg-brand-50 px-3 font-medium text-brand-950"
            title="Remove from this unit"
            onClick={async () => {
              await db().rpc("set_supervisor_unit", { p_profile_id: s.id, p_unit_id: null });
              router.refresh();
            }}
          >
            {s.full_name} ×
          </button>
        ))}
        {others.length ? (
          <select
            aria-label="Add a supervisor to this unit"
            className="min-h-10 rounded-lg bg-slate-50 px-2 ring-2 ring-slate-200"
            value=""
            onChange={async (e) => {
              await db().rpc("set_supervisor_unit", { p_profile_id: e.target.value, p_unit_id: unit.id });
              router.refresh();
            }}
          >
            <option value="">+ Add…</option>
            {others.map((s) => (
              <option key={s.id} value={s.id}>{s.full_name}</option>
            ))}
          </select>
        ) : null}
      </div>
    </div>
  );
}
