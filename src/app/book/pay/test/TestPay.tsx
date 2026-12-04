"use client";

import { useState } from "react";
import { outlineBtn, primaryBtn } from "../../_ui/BookShell";

export function TestPay({ order, booking }: { order: string; booking: string }) {
  const [busy, setBusy] = useState(false);
  async function finish(outcome: "success" | "failure") {
    setBusy(true);
    const res = await fetch("/api/book/pay/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ gateway: "test", order_id: order, outcome }),
    });
    window.location.href = `/book/bookings/${booking}?confirmed=1${res.ok ? "" : "&paid=0"}`;
  }
  return (
    <div className="sheet -mx-4 space-y-3 px-4 py-5">
      <p className="text-[0.9375rem] text-slate-700">
        This stands in for the UPI gateway until one is chosen. Choose what the gateway reports.
      </p>
      <button className={primaryBtn} disabled={busy} onClick={() => finish("success")}>
        Payment succeeds
      </button>
      <button className={outlineBtn} disabled={busy} onClick={() => finish("failure")}>
        Payment fails
      </button>
    </div>
  );
}
