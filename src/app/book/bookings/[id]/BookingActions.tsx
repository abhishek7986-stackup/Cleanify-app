"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { inputCls, outlineBtn, primaryBtn } from "../../_ui/BookShell";
import { payForBooking } from "../../_ui/pay";
import { customerBrowserClient } from "@/lib/book/browser";
import { money } from "@/lib/book/pricing";

export function BookingActions({
  bookingId,
  canPay,
  total,
  canRate,
  rating,
  googleReviewUrl,
  supportPhone,
}: {
  bookingId: string;
  canPay: boolean;
  total: number;
  canRate: boolean;
  rating: number | null;
  googleReviewUrl: string;
  supportPhone: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [stars, setStars] = useState(rating ?? 0);
  const [comment, setComment] = useState("");
  const [rated, setRated] = useState(rating !== null);

  async function pay() {
    setBusy(true);
    setErr(null);
    try {
      const ok = await payForBooking(bookingId);
      if (ok) router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function rate() {
    setBusy(true);
    setErr(null);
    const { error } = await customerBrowserClient().rpc("app_rate_booking", {
      p_booking_id: bookingId,
      p_rating: stars,
      p_comment: comment,
    });
    setBusy(false);
    if (error) return setErr(error.message);
    setRated(true);
    router.refresh();
  }

  return (
    <>
      {canRate ? (
        <section className="mt-5">
          <h2 className="section-label pb-2">{rated ? "Your rating" : "How did we do?"}</h2>
          <div className="sheet -mx-4 space-y-4 px-4 py-4">
            <div className="flex gap-1" role="radiogroup" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={stars === n}
                  aria-label={`${n} star${n > 1 ? "s" : ""}`}
                  disabled={rated}
                  onClick={() => setStars(n)}
                  className={`flex size-12 items-center justify-center text-3xl ${n <= stars ? "text-amber-500" : "text-slate-300"}`}
                >
                  ★
                </button>
              ))}
            </div>
            {!rated ? (
              <>
                <textarea
                  className={`${inputCls} min-h-20`}
                  maxLength={1000}
                  placeholder="Anything to tell us? (optional)"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  aria-label="Comment"
                />
                <button className={outlineBtn} disabled={!stars || busy} onClick={rate}>
                  Send rating
                </button>
              </>
            ) : (
              <p className="text-[0.9375rem] text-slate-700">Thank you for rating the crew.</p>
            )}
            {rated && googleReviewUrl ? (
              <a href={googleReviewUrl} target="_blank" rel="noopener" className={outlineBtn}>
                Review us on Google
              </a>
            ) : null}
          </div>
        </section>
      ) : null}

      {err ? <p role="alert" className="mt-4 rounded-lg bg-danger-50 px-3 py-2.5 text-sm font-medium text-danger-700">{err}</p> : null}

      {supportPhone ? (
        <p className="mt-5 text-center text-sm text-slate-600">
          Need to change or cancel? Call{" "}
          <a className="font-semibold text-brand-700 underline" href={`tel:${supportPhone}`}>{supportPhone}</a>
        </p>
      ) : null}

      {canPay ? (
        <div className="sticky bottom-0 z-30 -mx-4 mt-5 border-t border-brand-950/10 bg-white px-4 pb-[calc(var(--safe-bottom)+0.75rem)] pt-3 shadow-[0_-4px_16px_rgb(11_53_50/0.06)]">
          <button className={primaryBtn} disabled={busy} onClick={pay}>
            {busy ? "Opening payment…" : `Pay ${money(total)} now`}
          </button>
        </div>
      ) : null}
    </>
  );
}
