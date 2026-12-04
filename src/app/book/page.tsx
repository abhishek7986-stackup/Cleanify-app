import Link from "next/link";
import { BookShell, Band } from "./_ui/BookShell";
import { Chevron, ServiceIcon } from "./_ui/ServiceIcon";
import { bookingStatus, DOT, dayLabel } from "./_ui/status";
import { getCustomer } from "@/lib/book/server";
import { bookingSettings, fromPrice, istToday, listAppServices, myBookings } from "@/lib/book/data";
import { money } from "@/lib/book/pricing";

export const dynamic = "force-dynamic";

export default async function BookHome() {
  const [customer, services, settings] = await Promise.all([getCustomer(), listAppServices(), bookingSettings()]);
  const upcoming = customer
    ? (await myBookings()).filter((b) => !["COMPLETED", "CANCELLED", "NO_SHOW"].includes(b.job_status))
    : [];
  const today = istToday();

  return (
    <BookShell
      title={customer?.name ? `Hi, ${customer.name.split(" ")[0]}` : "Cleanify"}
      subtitle="Home cleaning in Hyderabad · one area at a time"
    >
      {upcoming.length ? (
        <Band label="Coming up">
          <ul className="divide-y divide-brand-950/[0.07]">
            {upcoming.slice(0, 2).map((b) => {
              const st = bookingStatus(b);
              return (
                <li key={b.id}>
                  <Link href={`/book/bookings/${b.id}`} className="flex min-h-16 items-center gap-3 py-3.5 active:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-slate-900">{b.title}</p>
                      <p className="flex items-center gap-2 text-sm text-slate-600">
                        <span className={`size-2 rounded-full ${DOT[st.tone]}`} aria-hidden />
                        <span className="truncate">{st.word} · {dayLabel(b.starts_at)}, {b.slot_label}</span>
                      </p>
                    </div>
                    <Chevron />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Band>
      ) : (
        <div className="-mx-4 bg-brand-950 px-4 pb-6 pt-2 text-white">
          <p className="text-[1.375rem] font-semibold leading-snug tracking-[-0.01em]">
            One area, done properly.
          </p>
          <p className="mt-1 text-[0.9375rem] text-white/80">
            Pick what needs cleaning, choose a 2-hour slot, and a trained crew of 1–2 comes over. Pay online or after the job.
          </p>
        </div>
      )}

      <Band label="What needs cleaning?">
        <ul className="divide-y divide-brand-950/[0.07]">
          {services.map((s) => {
            const opens = s.bookable_from && s.bookable_from > today ? s.bookable_from : null;
            return (
              <li key={s.service_key}>
                <Link
                  href={`/book/s/${s.service_key}`}
                  className="flex min-h-[4.5rem] items-center gap-3.5 py-3.5 active:bg-slate-50"
                >
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-800">
                    <ServiceIcon k={s.service_key} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-slate-900">{s.title}</span>
                    <span className="block truncate text-sm text-slate-600">{s.tagline}</span>
                    {opens ? (
                      <span className="mt-0.5 block text-xs font-semibold text-warn-700">
                        Slots from {new Date(`${opens}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                      </span>
                    ) : null}
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-xs text-slate-500">from</span>
                    <span className="block font-semibold tabular-nums text-slate-900">{money(fromPrice(s))}</span>
                  </span>
                  <Chevron />
                </Link>
              </li>
            );
          })}
        </ul>
      </Band>

      <Band label="How it works">
        <ol className="space-y-3 py-4 text-[0.9375rem] text-slate-700">
          <li className="flex gap-3"><Num n={1} />Choose the service and how many: tanks, seats, sq ft, panels.</li>
          <li className="flex gap-3"><Num n={2} />Pick a free slot and drop a pin on your home.</li>
          <li className="flex gap-3"><Num n={3} />Pay now by UPI, or after the work is done.</li>
          <li className="flex gap-3"><Num n={4} />See your crew&apos;s name and number, and before and after photos of the work.</li>
        </ol>
      </Band>

      {settings.supportPhone ? (
        <p className="mt-5 text-center text-sm text-slate-600">
          Questions? Call{" "}
          <a className="font-semibold text-brand-700 underline" href={`tel:${settings.supportPhone}`}>
            {settings.supportPhone}
          </a>
        </p>
      ) : null}
    </BookShell>
  );
}

function Num({ n }: { n: number }) {
  return (
    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold tabular-nums text-slate-700">
      {n}
    </span>
  );
}
