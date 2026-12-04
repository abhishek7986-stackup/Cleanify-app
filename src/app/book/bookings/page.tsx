import Link from "next/link";
import { BookShell } from "../_ui/BookShell";
import { Chevron } from "../_ui/ServiceIcon";
import { bookingStatus, DOT, dayLabel } from "../_ui/status";
import { requireCustomer } from "@/lib/book/server";
import { myBookings } from "@/lib/book/data";
import { money } from "@/lib/book/pricing";

export const metadata = { title: "My bookings" };
export const dynamic = "force-dynamic";

export default async function MyBookingsPage() {
  await requireCustomer("/book/bookings");
  const all = await myBookings();
  const open = all.filter((b) => !["COMPLETED", "CANCELLED", "NO_SHOW"].includes(b.job_status));
  const past = all.filter((b) => !open.includes(b));

  return (
    <BookShell title="My bookings">
      {all.length === 0 ? (
        <div className="sheet -mx-4 px-4 py-8 text-center">
          <p className="font-semibold text-slate-900">No bookings yet</p>
          <p className="mt-1 text-sm text-slate-600">Book your first clean in under a minute.</p>
          <Link href="/book" className="mt-4 inline-flex min-h-12 items-center rounded-lg bg-brand-950 px-5 font-semibold text-white">
            See services
          </Link>
        </div>
      ) : null}
      {[["Upcoming", open], ["Past", past]].map(([label, list]) =>
        (list as typeof all).length ? (
          <section key={label as string} className="mt-5 first:mt-0">
            <h2 className="section-label pb-2">{label as string}</h2>
            <ul className="sheet -mx-4 divide-y divide-brand-950/[0.07] px-4">
              {(list as typeof all).map((b) => {
                const st = bookingStatus(b);
                return (
                  <li key={b.id}>
                    <Link href={`/book/bookings/${b.id}`} className="flex min-h-[4.5rem] items-center gap-3 py-3.5 active:bg-slate-50">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-slate-900">{b.title}</p>
                        <p className="text-sm tabular-nums text-slate-600">{dayLabel(b.starts_at)}, {b.slot_label}</p>
                        <p className="mt-0.5 flex items-center gap-2 text-sm text-slate-700">
                          <span className={`size-2 rounded-full ${DOT[st.tone]}`} aria-hidden />
                          {st.word}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold tabular-nums text-slate-900">{money(b.total)}</p>
                        <p className={`text-xs font-semibold ${b.pay_status === "paid" ? "text-ok-700" : "text-slate-500"}`}>
                          {b.pay_status === "paid" ? "Paid" : b.payment_marked ? "Paid to crew" : "To pay"}
                        </p>
                      </div>
                      <Chevron />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null,
      )}
    </BookShell>
  );
}
