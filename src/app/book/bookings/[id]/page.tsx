import { notFound } from "next/navigation";
import { BookShell } from "../../_ui/BookShell";
import { bookingStatus, DOT, dayLabel } from "../../_ui/status";
import { BookingActions } from "./BookingActions";
import { createCustomerClient, requireCustomer } from "@/lib/book/server";
import { bookingSettings, myBookings } from "@/lib/book/data";
import { money, plural } from "@/lib/book/pricing";
import { createAdminClient } from "@/lib/supabase/server";

export const metadata = { title: "Booking" };
export const dynamic = "force-dynamic";

const STEPS = ["Booked", "Crew assigned", "Cleaning", "Done"];

export default async function BookingPage(props: PageProps<"/book/bookings/[id]">) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  await requireCustomer(`/book/bookings/${id}`);
  const [booking] = await myBookings(id);
  if (!booking) notFound();
  const settings = await bookingSettings();
  const st = bookingStatus(booking);
  const confirmed = sp.confirmed === "1";
  const payFailed = sp.paid === "0";

  // Before/after photos once the job is done. The function only returns this
  // customer's own job's photos; the links are signed here and last an hour.
  let photos: { kind: string; label: string | null; url: string }[] = [];
  if (booking.job_status === "COMPLETED") {
    const sb = await createCustomerClient();
    const { data } = await sb.rpc("app_booking_photos", { p_booking_id: id });
    const rows = (data ?? []) as { kind: string; label: string | null; storage_bucket: string; storage_path: string }[];
    if (rows.length) {
      const admin = createAdminClient();
      photos = (
        await Promise.all(
          rows.map(async (r) => {
            const { data: signed } = await admin.storage.from(r.storage_bucket).createSignedUrl(r.storage_path, 3600);
            return signed ? { kind: r.kind, label: r.label, url: signed.signedUrl } : null;
          }),
        )
      ).filter(Boolean) as typeof photos;
    }
  }

  const canPay =
    settings.onlinePayment && booking.pay_status === "unpaid" && !booking.payment_marked && booking.job_status !== "CANCELLED";

  return (
    <BookShell title={booking.title} subtitle={`Booking ${booking.booking_number}`} back="/book/bookings" tabs={false}>
      {confirmed ? (
        <div className="-mx-4 bg-ok-50 px-4 py-5" role="status">
          <p className="flex items-center gap-2.5 text-[1.375rem] font-semibold tracking-[-0.01em] text-ok-700">
            <span className="flex size-8 items-center justify-center rounded-full bg-ok-600 text-white" aria-hidden>✓</span>
            Booking confirmed
          </p>
          <p className="mt-1.5 text-[0.9375rem] text-slate-700">
            {dayLabel(booking.starts_at)}, {booking.slot_label}. We will assign a crew and you will see their name here.
            {booking.pay_status === "paid" ? ` Payment of ${money(booking.total)} received.` : ""}
          </p>
        </div>
      ) : null}
      {payFailed ? (
        <p role="alert" className="-mx-4 bg-danger-50 px-4 py-3 text-sm font-medium text-danger-700">
          The payment did not go through. Your slot is still booked: pay again below, or pay the crew after the job.
        </p>
      ) : null}

      <section className="sheet -mx-4 mt-4 px-4 py-4">
        <p className="flex items-center gap-2.5 text-lg font-semibold text-slate-900">
          <span className={`size-2.5 rounded-full ${DOT[st.tone]}`} aria-hidden />
          {st.word}
        </p>
        {st.step > 0 ? (
          <ol className="mt-4 flex items-start" aria-label="Progress">
            {STEPS.map((label, i) => {
              const done = i < st.step;
              return (
                <li key={label} className="relative flex flex-1 flex-col items-center">
                  {i > 0 ? <span className={`absolute right-1/2 top-3 h-0.5 w-full ${i < st.step ? "bg-brand-950" : "bg-slate-200"}`} aria-hidden /> : null}
                  <span className={`relative z-10 flex size-6 items-center justify-center rounded-full text-[11px] font-semibold ${done ? "bg-brand-950 text-white" : "bg-slate-100 text-slate-500"}`}>
                    {done ? "✓" : i + 1}
                  </span>
                  <span className={`mt-1 text-center text-[11px] ${done ? "font-semibold text-slate-900" : "text-slate-500"}`}>{label}</span>
                </li>
              );
            })}
          </ol>
        ) : null}
      </section>

      {booking.crew_name ? (
        <section className="mt-5">
          <h2 className="section-label pb-2">Your crew</h2>
          <div className="sheet -mx-4 flex min-h-16 items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-900">{booking.crew_name}</p>
              <p className="text-sm text-slate-600">
                {booking.crew_phone ? `Crew lead · ${booking.crew_phone}` : booking.job_status === "COMPLETED" ? "Crew lead" : "Their number shows here on the day of the job"}
              </p>
            </div>
            {booking.crew_phone ? (
              <a href={`tel:${booking.crew_phone}`} className="flex min-h-12 items-center rounded-lg border border-brand-950/15 px-4 font-semibold text-brand-950 active:bg-brand-50">
                Call
              </a>
            ) : null}
          </div>
        </section>
      ) : null}

      {photos.length ? (
        <section className="mt-5">
          <h2 className="section-label pb-2">Before and after</h2>
          <div className="sheet -mx-4 grid grid-cols-2 gap-2 px-4 py-4">
            {photos.map((p, i) => (
              <figure key={i}>
                {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed links */}
                <img src={p.url} alt={`${p.kind === "SITE_BEFORE" ? "Before" : "After"}${p.label ? `, ${p.label}` : ""}`} className="aspect-[3/4] w-full rounded-lg object-cover" />
                <figcaption className="mt-1 text-xs font-medium text-slate-600">
                  {p.kind === "SITE_BEFORE" ? "Before" : "After"}{p.label ? ` · ${p.label}` : ""}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-5">
        <h2 className="section-label pb-2">Details</h2>
        <div className="sheet -mx-4 divide-y divide-brand-950/[0.07] px-4">
          <Row k="When" v={`${dayLabel(booking.starts_at)}, ${booking.slot_label ?? ""}`} />
          <Row k="Where" v={booking.address.address_line + (booking.address.landmark ? ` (near ${booking.address.landmark})` : "")} />
          {booking.lines.map((l) => (
            <Row key={l.key} k={l.label} v={`${plural(l.qty, l.unit)} · ${money(l.amount)}`} />
          ))}
          {Number(booking.discount) > 0 ? <Row k={`Discount (${booking.code_used})`} v={`− ${money(booking.discount)}`} /> : null}
          <Row k="Total" v={money(booking.total)} strong />
          <Row
            k="Payment"
            v={
              booking.pay_status === "paid"
                ? "Paid online"
                : booking.payment_marked
                  ? "Paid to the crew"
                  : booking.pay_mode === "online"
                    ? "Not paid yet · pay now, or pay the crew after"
                    : "Pay after the service (UPI or cash)"
            }
          />
        </div>
      </section>

      <BookingActions
        bookingId={booking.id}
        canPay={canPay}
        total={Number(booking.total)}
        canRate={booking.job_status === "COMPLETED"}
        rating={booking.rating}
        googleReviewUrl={settings.googleReviewUrl}
        supportPhone={settings.supportPhone}
      />
    </BookShell>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex min-h-12 items-start justify-between gap-4 py-3">
      <span className="shrink-0 text-slate-600">{k}</span>
      <span className={`text-right tabular-nums ${strong ? "text-lg font-semibold text-slate-950" : "font-medium text-slate-900"}`}>{v}</span>
    </div>
  );
}
