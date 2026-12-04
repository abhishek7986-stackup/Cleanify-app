"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { inputCls, outlineBtn } from "../_ui/BookShell";
import { customerBrowserClient } from "@/lib/book/browser";
import { money } from "@/lib/book/pricing";
import type { SavedAddress } from "@/lib/book/types";

export function AccountForms({
  name,
  referralCode,
  referral,
  addresses,
  rewards,
  supportPhone,
}: {
  name: string;
  referralCode: string;
  referral: { enabled: boolean; friend_discount: number; reward_amount: number } | null;
  addresses: SavedAddress[];
  rewards: { code: string; value: number; valid_to: string | null; is_active: boolean }[];
  supportPhone: string;
}) {
  const router = useRouter();
  const [n, setN] = useState(name);
  const [msg, setMsg] = useState<string | null>(null);
  const sb = customerBrowserClient();

  const shareText = referral
    ? `Book home cleaning with Cleanify and get ${money(referral.friend_discount)} off your first booking. Use my code ${referralCode}: ${typeof window !== "undefined" ? window.location.origin : ""}/book`
    : "";

  return (
    <>
      <section>
        <h2 className="section-label pb-2 pt-4">Your name</h2>
        <form
          className="sheet -mx-4 flex gap-2 px-4 py-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const { error } = await sb.rpc("app_save_profile", { p_name: n });
            setMsg(error ? error.message : "Saved");
            router.refresh();
          }}
        >
          <input className={inputCls} value={n} onChange={(e) => setN(e.target.value)} aria-label="Your name" />
          <button className="min-h-12 shrink-0 rounded-lg border border-brand-950/15 px-4 font-semibold text-brand-950" disabled={n.trim().length < 2 || n === name}>
            Save
          </button>
        </form>
        {msg ? <p className="mt-2 text-sm text-slate-600" role="status">{msg}</p> : null}
      </section>

      {referral?.enabled && referralCode ? (
        <section className="mt-5">
          <h2 className="section-label pb-2">Refer a friend</h2>
          <div className="sheet -mx-4 space-y-3 px-4 py-4">
            <p className="text-[0.9375rem] text-slate-700">
              Your friend gets {money(referral.friend_discount)} off their first booking. When their job is done, you get a{" "}
              {money(referral.reward_amount)} code for your next one.
            </p>
            <p className="rounded-lg bg-brand-50 py-3 text-center text-2xl font-semibold tracking-widest text-brand-950" aria-label="Your referral code">
              {referralCode}
            </p>
            <a className={outlineBtn} href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener">
              Share on WhatsApp
            </a>
          </div>
        </section>
      ) : null}

      {rewards.length ? (
        <section className="mt-5">
          <h2 className="section-label pb-2">Your reward codes</h2>
          <ul className="sheet -mx-4 divide-y divide-brand-950/[0.07] px-4">
            {rewards.map((r) => (
              <li key={r.code} className="flex min-h-14 items-center justify-between">
                <span className="font-semibold tracking-wider text-slate-900">{r.code}</span>
                <span className="text-sm tabular-nums text-slate-600">
                  {money(r.value)} off{r.valid_to ? ` · till ${new Date(r.valid_to).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-5">
        <h2 className="section-label pb-2">Saved addresses</h2>
        {addresses.length ? (
          <ul className="sheet -mx-4 divide-y divide-brand-950/[0.07] px-4">
            {addresses.map((a) => (
              <li key={a.id} className="flex min-h-16 items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900">{a.label}</p>
                  <p className="truncate text-sm text-slate-600">{a.address_line}</p>
                </div>
                <button
                  className="tap px-2 text-sm font-semibold text-danger-700"
                  onClick={async () => {
                    await sb.from("customer_addresses").delete().eq("id", a.id);
                    router.refresh();
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sheet -mx-4 px-4 py-4 text-sm text-slate-600">Addresses you save while booking appear here.</p>
        )}
      </section>

      <section className="mt-5 space-y-3">
        {supportPhone ? (
          <a className={outlineBtn} href={`tel:${supportPhone}`}>Call Cleanify</a>
        ) : null}
        <button
          className={outlineBtn}
          onClick={async () => {
            await fetch("/api/book/signout", { method: "POST" });
            router.replace("/book");
            router.refresh();
          }}
        >
          Sign out
        </button>
      </section>
    </>
  );
}
