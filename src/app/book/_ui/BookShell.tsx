import Link from "next/link";
import { BookTabs } from "./BookTabs";

/**
 * The customer app's frame, in the same system as Cleanify Operations: a deep
 * teal bar, white bands on the grey canvas, and one action pinned to the
 * bottom. `back` makes it a focused step (no tab bar).
 */
export function BookShell({
  title,
  subtitle,
  back,
  action,
  tabs = !back,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  back?: string;
  action?: React.ReactNode;
  tabs?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 bg-brand-950 text-white">
        <div className="mx-auto flex w-full max-w-xl items-center gap-1 px-2 pb-2 pt-[calc(var(--safe-top)+0.5rem)]">
          {back ? (
            <Link
              href={back}
              aria-label="Back"
              className="flex size-12 shrink-0 items-center justify-center rounded-full active:bg-white/10"
            >
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M19 12H5M11 18l-6-6 6-6" />
              </svg>
            </Link>
          ) : (
            <span className="w-2 shrink-0" aria-hidden />
          )}
          <div className="min-w-0 flex-1 py-1.5">
            <h1 className="truncate text-[1.25rem] font-semibold leading-tight tracking-[-0.01em]">{title}</h1>
            {subtitle ? <p className="mt-0.5 truncate text-[0.8125rem] text-white/75">{subtitle}</p> : null}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-6">{children}</main>

      {action || tabs ? (
        <div className="sticky bottom-0 z-30">
          {action ? (
            <div className="border-t border-brand-950/10 bg-white px-4 py-3 shadow-[0_-4px_16px_rgb(11_53_50/0.06)]">
              <div className="mx-auto w-full max-w-xl">{action}</div>
            </div>
          ) : null}
          {tabs ? <BookTabs /> : null}
          {action && !tabs ? <div className="h-[var(--safe-bottom)] bg-white" /> : null}
        </div>
      ) : null}
    </div>
  );
}

/** A full-bleed white band. */
export function Band({ label, children, className = "" }: { label?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className="mt-5 first:mt-0">
      {label ? <h2 className="section-label px-0 pb-2">{label}</h2> : null}
      <div className={`sheet -mx-4 px-4 ${className}`}>{children}</div>
    </section>
  );
}

export const primaryBtn =
  "flex min-h-14 w-full items-center justify-center gap-2 rounded-lg bg-brand-950 px-4 text-base font-semibold text-white active:bg-brand-900 disabled:bg-slate-200 disabled:text-slate-500";
export const outlineBtn =
  "flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-brand-950/15 bg-white px-4 text-[0.9375rem] font-semibold text-brand-950 active:bg-brand-50 disabled:opacity-50";
export const inputCls =
  "block w-full rounded-lg bg-slate-50 px-4 py-3 text-base text-slate-900 ring-2 ring-slate-200 outline-none focus:ring-brand-600";
