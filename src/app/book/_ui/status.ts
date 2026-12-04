import type { MyBooking } from "@/lib/book/types";

/** The job's state in the customer's words, with the dot colour beside it. */
export function bookingStatus(b: Pick<MyBooking, "job_status" | "crew_name">): {
  word: string;
  tone: "ok" | "wait" | "go" | "off";
  step: number;
} {
  switch (b.job_status) {
    case "DRAFT":
      return { word: "Booked · assigning a crew", tone: "wait", step: 1 };
    case "ASSIGNED":
      return { word: "Crew assigned", tone: "go", step: 2 };
    case "CHECKED_IN":
    case "EN_ROUTE":
      return { word: "Crew on the way", tone: "go", step: 3 };
    case "ON_SITE":
    case "IN_PROGRESS":
      return { word: "Cleaning in progress", tone: "go", step: 3 };
    case "COMPLETED":
      return { word: "Done", tone: "ok", step: 4 };
    case "NO_SHOW":
      return { word: "Missed visit · we will call you", tone: "off", step: 0 };
    default:
      return { word: "Cancelled", tone: "off", step: 0 };
  }
}

export const DOT: Record<string, string> = {
  ok: "bg-ok-600",
  wait: "bg-amber-500 animate-pulse",
  go: "bg-brand-700",
  off: "bg-slate-400",
};

const IST = "Asia/Kolkata";
export function dayLabel(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: IST });
}
export function dateOnlyLabel(ymd: string) {
  return new Date(`${ymd}T00:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: IST });
}
