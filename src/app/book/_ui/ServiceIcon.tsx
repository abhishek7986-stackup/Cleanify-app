/** Line icons for the eight services: 2px strokes, round caps, like the rest of the app. */
const PATHS: Record<string, string> = {
  water_tank_cleaning: "M6 6h12v13a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zM6 6c0-1.7 2.7-3 6-3s6 1.3 6 3M9 13c1 .8 2 .8 3 0s2-.8 3 0M9 17c1 .8 2 .8 3 0s2-.8 3 0",
  sofa_shampoo: "M4 11V8a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v3M2 12a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1zM5 18v2M19 18v2",
  carpet_shampoo: "M5 4h14v16H5zM5 8h14M5 16h14M8 4v-1M12 4V3M16 4V3M8 20v1M12 20v1M16 20v1",
  interlock_cleaning: "M3 3h8v5H3zM13 3h8v5h-8zM3 10h5v5H3zM10 10h11v5H10zM3 17h11v4H3zM16 17h5v4h-5z",
  solar_panel_cleaning: "M4 14 7 4h10l3 10zM5.5 9h13M10 4l-1 10M14 4l1 10M12 14v4M8 21h8",
  kitchen_cleaning: "M4 3h16v18H4zM4 9h16M8 6h.01M12 6h.01M9 13h6M12 13v4",
  fan_light_cleaning: "M12 12m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12 10c-1-4 0-7 2-7s2 3-2 7M14 12c4-1 7 0 7 2s-3 2-7-2M12 14c1 4 0 7-2 7s-2-3 2-7M10 12c-4 1-7 0-7-2s3-2 7 2",
  bathroom_cleaning: "M4 12h16v3a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM6 12V5a2 2 0 0 1 4 0M8 20l-1 2M16 20l1 2",
};

export function ServiceIcon({ k, className = "size-6" }: { k: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[k] ?? "M12 3v18M3 12h18"} />
    </svg>
  );
}

export function Chevron() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m9 5 7 7-7 7" />
    </svg>
  );
}
