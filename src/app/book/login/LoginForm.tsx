"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { inputCls, primaryBtn } from "../_ui/BookShell";
import { customerBrowserClient } from "@/lib/book/browser";

export function LoginForm({ next, askNameOnly }: { next: string; askNameOnly: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<"phone" | "code" | "name">(askNameOnly ? "name" : "phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState("");

  async function post(url: string, body: object) {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? "Something went wrong. Try again.");
    return json;
  }

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await post("/api/book/otp/send", { phone });
      setSentTo(r.phone);
      setStep("code");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await post("/api/book/otp/verify", { phone, code });
      if (r.needsName) setStep("name");
      else {
        router.replace(next);
        router.refresh();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await customerBrowserClient().rpc("app_save_profile", { p_name: name });
    setBusy(false);
    if (err) return setError(err.message);
    router.replace(next);
    router.refresh();
  }

  return (
    <div className="sheet -mx-4 px-4 pb-5 pt-5">
      {step === "phone" ? (
        <form onSubmit={sendCode} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block font-semibold text-slate-900">Mobile number</span>
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-slate-100 px-3 py-3 font-semibold tabular-nums text-slate-700">+91</span>
              <input
                className={inputCls}
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={10}
                placeholder="10-digit number"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                aria-label="Mobile number"
                autoFocus
              />
            </div>
          </label>
          <p className="text-sm text-slate-600">We send a 6-digit code by SMS. No password needed.</p>
          {error ? <Err msg={error} /> : null}
          <button className={primaryBtn} disabled={busy || phone.length !== 10}>
            {busy ? "Sending…" : "Send code"}
          </button>
        </form>
      ) : step === "code" ? (
        <form onSubmit={verify} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block font-semibold text-slate-900">Enter the code sent to {sentTo}</span>
            <input
              className={`${inputCls} text-center text-2xl tracking-[0.4em] tabular-nums`}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              aria-label="6-digit code"
              autoFocus
            />
          </label>
          {error ? <Err msg={error} /> : null}
          <button className={primaryBtn} disabled={busy || code.length !== 6}>
            {busy ? "Checking…" : "Continue"}
          </button>
          <div className="flex justify-between text-sm">
            <button type="button" className="tap font-semibold text-brand-700" onClick={() => { setStep("phone"); setCode(""); }}>
              Change number
            </button>
            <button type="button" className="tap font-semibold text-brand-700" onClick={() => sendCode()} disabled={busy}>
              Send again
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={saveName} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block font-semibold text-slate-900">Your name</span>
            <input className={inputCls} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Your name" autoFocus />
          </label>
          <p className="text-sm text-slate-600">So the crew knows who to ask for.</p>
          {error ? <Err msg={error} /> : null}
          <button className={primaryBtn} disabled={busy || name.trim().length < 2}>
            {busy ? "Saving…" : "Continue"}
          </button>
        </form>
      )}
    </div>
  );
}

export function Err({ msg }: { msg: string }) {
  return <p role="alert" className="rounded-lg bg-danger-50 px-3 py-2.5 text-sm font-medium text-danger-700">{msg}</p>;
}
