import Link from "next/link";

const TABS = [
  { key: "bookings", href: "/sales/app", label: "Bookings" },
  { key: "capacity", href: "/sales/app/capacity", label: "Capacity" },
  { key: "prices", href: "/sales/app/prices", label: "Prices" },
  { key: "offers", href: "/sales/app/offers", label: "Offers" },
] as const;

/** Sections of the customer app, for the office. */
export function AppTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav aria-label="Customer app sections" className="grid grid-cols-4 gap-1 rounded-lg bg-slate-900/[0.05] p-1">
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={`flex min-h-11 items-center justify-center rounded-xl px-1 text-center text-sm font-semibold ${
            t.key === active ? "bg-white text-slate-900 shadow-[0_1px_2px_rgb(15_23_42/0.08),0_0_0_1px_rgb(15_23_42/0.06)]" : "text-slate-500"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
