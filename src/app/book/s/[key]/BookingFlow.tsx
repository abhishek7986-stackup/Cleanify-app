"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import dynamicImport from "next/dynamic";
import { BookShell, inputCls, outlineBtn, primaryBtn } from "../../_ui/BookShell";
import { ServiceIcon } from "../../_ui/ServiceIcon";
import { dateOnlyLabel } from "../../_ui/status";
import { payForBooking } from "../../_ui/pay";
import { customerBrowserClient } from "@/lib/book/browser";
import { defaultAnswers, localQuote, money, plural } from "@/lib/book/pricing";
import type { Answers, AppService, FreeSlot, PriceItem, Quote, SavedAddress, Tank } from "@/lib/book/types";

const MapPin = dynamicImport(() => import("@/components/MapPin").then((m) => m.MapPin), {
  ssr: false,
  loading: () => <div className="h-[280px] rounded-lg bg-slate-100" />,
});

type Step = "details" | "slot" | "address" | "review";
const STEPS: { key: Step; label: string }[] = [
  { key: "details", label: "Details" },
  { key: "slot", label: "Slot" },
  { key: "address", label: "Address" },
  { key: "review", label: "Pay" },
];

type NewAddress = { address_line: string; landmark: string; label: string; save: boolean };

type State = {
  step: Step;
  answers: Answers;
  day: string | null;
  slot: FreeSlot | null;
  addressId: string | null; // a saved address, or null for a new one
  pin: { lat: number; lng: number } | null;
  newAddress: NewAddress;
  code: string;
  note: string;
  payMode: "online" | "after";
};

const TANK_SIZES = [500, 1000, 1500, 2000, 3000, 5000];

export function BookingFlow({
  service,
  signedIn,
  customerName,
  addresses,
  onlinePayment,
  resumeStep,
}: {
  service: AppService;
  signedIn: boolean;
  customerName: string;
  addresses: SavedAddress[];
  onlinePayment: boolean;
  resumeStep: string | null;
}) {
  const router = useRouter();
  const storeKey = `cleanify-book:${service.service_key}`;
  const [s, setS] = useState<State>(() => ({
    step: "details",
    answers: defaultAnswers(service.pricing),
    day: null,
    slot: null,
    addressId: addresses[0]?.id ?? null,
    pin: null,
    newAddress: { address_line: "", landmark: "", label: "Home", save: true },
    code: "",
    note: "",
    payMode: onlinePayment ? "online" : "after",
  }));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Saving waits until anything saved earlier has been read back, or the
  // first save would overwrite it with the defaults.
  const [restored, setRestored] = useState(false);

  // Coming back from sign-in: pick up where the customer left off.
  useEffect(() => {
    let prev: State | null = null;
    try {
      const saved = sessionStorage.getItem(storeKey);
      prev = saved ? (JSON.parse(saved) as State) : null;
    } catch {
      /* nothing saved */
    }
    if (prev) {
      const step = (resumeStep as Step) || prev.step;
      const restoredState: State = {
        ...prev,
        step: STEPS.some((x) => x.key === step) ? step : "details",
        addressId: prev.addressId && addresses.some((a) => a.id === prev.addressId) ? prev.addressId : addresses[0]?.id ?? null,
        payMode: onlinePayment ? prev.payMode : "after",
      };
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring once from session storage
      setS(restoredState);
    }
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!restored) return;
    try {
      sessionStorage.setItem(storeKey, JSON.stringify(s));
    } catch {
      /* private mode */
    }
  }, [s, storeKey, restored]);

  const set = useCallback((patch: Partial<State>) => setS((prev) => ({ ...prev, ...patch })), []);
  const local = useMemo(() => localQuote(service.pricing, s.answers), [service.pricing, s.answers]);

  function go(step: Step) {
    setError(null);
    if ((step === "address" || step === "review") && !signedIn) {
      sessionStorage.setItem(storeKey, JSON.stringify({ ...s, step }));
      router.push(`/book/login?next=${encodeURIComponent(`/book/s/${service.service_key}?step=${step}`)}`);
      return;
    }
    set({ step });
    window.scrollTo({ top: 0 });
  }

  const stepIndex = STEPS.findIndex((x) => x.key === s.step);
  const back = stepIndex === 0 ? "/book" : undefined;

  let action: React.ReactNode;
  if (s.step === "details") {
    action = (
      <button className={primaryBtn} disabled={local.charge <= 0} onClick={() => go("slot")}>
        Choose a slot · {money(local.charge)}
      </button>
    );
  } else if (s.step === "slot") {
    action = (
      <button className={primaryBtn} disabled={!s.slot} onClick={() => go("address")}>
        {s.slot ? `Continue · ${dateOnlyLabel(s.slot.day)}, ${s.slot.label}` : "Pick a slot"}
      </button>
    );
  } else if (s.step === "address") {
    const ok = s.addressId
      ? true
      : Boolean(s.pin && s.newAddress.address_line.trim().length >= 5);
    action = (
      <button className={primaryBtn} disabled={!ok} onClick={() => go("review")}>
        Continue to payment
      </button>
    );
  }

  return (
    <BookShell
      title={service.title}
      subtitle={service.tagline}
      back={back}
      tabs={false}
      action={s.step === "review" ? undefined : action}
    >
      <Stepper index={stepIndex} onJump={(i) => i < stepIndex && go(STEPS[i].key)} />
      {stepIndex > 0 ? (
        <button type="button" onClick={() => go(STEPS[stepIndex - 1].key)} className="tap -ml-1 mt-1 text-sm font-semibold text-brand-700">
          ← Back to {STEPS[stepIndex - 1].label.toLowerCase()}
        </button>
      ) : null}

      {s.step === "details" ? (
        <Details service={service} answers={s.answers} onChange={(answers) => set({ answers })} local={local} />
      ) : null}
      {s.step === "slot" ? (
        <SlotPicker serviceKey={service.service_key} day={s.day} slot={s.slot} onDay={(day) => set({ day, slot: null })} onSlot={(slot) => set({ slot, day: slot.day })} />
      ) : null}
      {s.step === "address" ? (
        <AddressStep
          addresses={addresses}
          addressId={s.addressId}
          pin={s.pin}
          newAddress={s.newAddress}
          onPick={(addressId) => set({ addressId })}
          onPin={(pin) => set({ pin })}
          onNew={(newAddress) => set({ newAddress })}
        />
      ) : null}
      {s.step === "review" ? (
        <Review
          service={service}
          state={s}
          addresses={addresses}
          customerName={customerName}
          onlinePayment={onlinePayment}
          set={set}
          busy={busy}
          error={error}
          onConfirm={async (quote) => {
            setBusy(true);
            setError(null);
            const addr = s.addressId ? addresses.find((a) => a.id === s.addressId) : null;
            const { data, error: err } = await customerBrowserClient().rpc("app_book", {
              p: {
                service_key: service.service_key,
                answers: s.answers,
                slot_date: s.slot!.day,
                slot_key: s.slot!.slot_key,
                pay_mode: s.payMode,
                code: quote.code.ok ? s.code : "",
                note: s.note,
                address: addr
                  ? { id: addr.id, address_line: addr.address_line, landmark: addr.landmark, lat: addr.lat, lng: addr.lng }
                  : { ...s.newAddress, lat: s.pin!.lat, lng: s.pin!.lng },
              },
            });
            if (err) {
              setBusy(false);
              setError(err.message);
              if (/slot/i.test(err.message)) set({ slot: null });
              return;
            }
            const booking = data as { booking_id: string };
            sessionStorage.removeItem(storeKey);
            if (s.payMode === "online") {
              try {
                await payForBooking(booking.booking_id);
              } catch {
                /* the booking stands; they can pay from the booking page */
              }
            }
            router.replace(`/book/bookings/${booking.booking_id}?confirmed=1`);
          }}
        />
      ) : null}
    </BookShell>
  );
}

/* ------------------------------------------------------------------ stepper */

function Stepper({ index, onJump }: { index: number; onJump: (i: number) => void }) {
  return (
    <ol className="-mx-4 flex items-start bg-white px-4 pb-3 pt-4 shadow-[0_1px_0_rgb(11_53_50/0.08)]" aria-label="Booking steps">
      {STEPS.map((st, i) => {
        const done = i < index;
        const cur = i === index;
        return (
          <li key={st.key} className="relative flex flex-1 flex-col items-center">
            {i > 0 ? (
              <span className={`absolute right-1/2 top-3.5 h-0.5 w-full -translate-y-1/2 ${i <= index ? "bg-brand-950" : "bg-slate-200"}`} aria-hidden />
            ) : null}
            <button
              type="button"
              onClick={() => onJump(i)}
              disabled={!done}
              aria-current={cur ? "step" : undefined}
              className={`relative z-10 flex size-7 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                done ? "bg-brand-950 text-white" : cur ? "bg-white text-brand-950 ring-2 ring-brand-950" : "bg-slate-100 text-slate-500"
              }`}
            >
              {done ? "✓" : i + 1}
            </button>
            <span className={`mt-1 text-[11px] ${done || cur ? "font-semibold text-slate-900" : "text-slate-500"}`}>{st.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

/* ------------------------------------------------------------------ details */

function Details({
  service,
  answers,
  onChange,
  local,
}: {
  service: AppService;
  answers: Answers;
  onChange: (a: Answers) => void;
  local: ReturnType<typeof localQuote>;
}) {
  const tankItem = service.pricing.items.find((i) => i.per_litres);
  return (
    <>
      <section className="sheet -mx-4 mt-4 px-4 py-4">
        <div className="flex gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-800">
            <ServiceIcon k={service.service_key} />
          </span>
          <p className="text-[0.9375rem] text-slate-700">{service.includes}</p>
        </div>
      </section>

      {tankItem ? (
        <TankList tanks={answers.tanks ?? []} item={tankItem} onChange={(tanks) => onChange({ ...answers, tanks })} />
      ) : (
        <section className="mt-5">
          <h2 className="section-label pb-2">How many?</h2>
          <div className="sheet -mx-4 divide-y divide-brand-950/[0.07] px-4">
            {service.pricing.items.map((item) => (
              <QtyRow
                key={item.key}
                item={item}
                value={answers.qty[item.key] ?? 0}
                onChange={(v) => onChange({ ...answers, qty: { ...answers.qty, [item.key]: v } })}
              />
            ))}
          </div>
        </section>
      )}

      {service.service_key === "solar_panel_cleaning" ? (
        <section className="mt-5">
          <h2 className="section-label pb-2">About the panels</h2>
          <div className="sheet -mx-4 space-y-4 px-4 py-4">
            <Chips
              label="How does the crew reach them?"
              value={answers.roof_access ?? "stairs"}
              options={[["stairs", "Stairs"], ["ladder", "Ladder"], ["lift", "Lift"]]}
              onChange={(v) => onChange({ ...answers, roof_access: v as Answers["roof_access"] })}
            />
            <Chips
              label="Where are they mounted?"
              value={answers.mounting ?? "rooftop"}
              options={[["rooftop", "Rooftop"], ["ground", "Ground"], ["carport", "Carport / shed"]]}
              onChange={(v) => onChange({ ...answers, mounting: v as Answers["mounting"] })}
            />
          </div>
        </section>
      ) : null}

      <section className="mt-5">
        <h2 className="section-label pb-2">Price</h2>
        <div className="sheet -mx-4 px-4 py-3">
          {local.lines.map((l) => (
            <div key={l.label} className="flex min-h-10 items-center justify-between text-[0.9375rem] text-slate-700">
              <span>{l.label} · {l.unit === "tank" ? plural(l.qty, "tank") : `${plural(l.qty, l.unit)} × ${money(l.price)}`}</span>
              <span className="tabular-nums">{money(l.amount)}</span>
            </div>
          ))}
          {local.minApplied ? (
            <div className="flex min-h-10 items-center justify-between text-sm text-slate-600">
              <span>Minimum charge</span>
              <span className="tabular-nums">{money(service.pricing.min_charge)}</span>
            </div>
          ) : null}
          <div className="mt-1 flex min-h-12 items-center justify-between border-t border-brand-950/[0.07] pt-2">
            <span className="font-semibold text-slate-900">Total</span>
            <span className="text-xl font-semibold tabular-nums text-slate-950" aria-live="polite">{money(local.charge)}</span>
          </div>
        </div>
      </section>
    </>
  );
}

function QtyRow({ item, value, onChange }: { item: PriceItem; value: number; onChange: (v: number) => void }) {
  const step = item.step ?? 1;
  const fixed = item.min === item.max;
  const big = item.unit === "sq ft";
  const clamp = (v: number) => Math.min(item.max, Math.max(item.min, Math.round(v)));
  return (
    <div className="flex min-h-[4.5rem] items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-slate-900">{item.label}</p>
        <p className="text-sm text-slate-600">
          {money(item.price)} per {item.unit}
          {item.min > 0 && !fixed ? ` · min ${plural(item.min, item.unit)}` : ""}
        </p>
      </div>
      {fixed ? (
        <span className="font-semibold tabular-nums text-slate-900">{plural(value, item.unit)}</span>
      ) : (
        <div className="flex items-center gap-1">
          <StepBtn label={`Fewer ${item.label.toLowerCase()}`} disabled={value <= item.min} onClick={() => onChange(clamp(value - step))}>−</StepBtn>
          {big ? (
            <input
              aria-label={`${item.label} in ${item.unit}`}
              inputMode="numeric"
              className="h-12 w-20 rounded-lg bg-slate-50 text-center text-base font-semibold tabular-nums ring-2 ring-slate-200 outline-none focus:ring-brand-600"
              value={value}
              onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "")) || 0)}
              onBlur={() => onChange(clamp(value))}
            />
          ) : (
            <span className="w-10 text-center text-lg font-semibold tabular-nums" aria-label={`${item.label}: ${value}`}>{value}</span>
          )}
          <StepBtn label={`More ${item.label.toLowerCase()}`} disabled={value >= item.max} onClick={() => onChange(clamp(value + step))}>+</StepBtn>
        </div>
      )}
    </div>
  );
}

function StepBtn({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-12 items-center justify-center rounded-lg border border-brand-950/15 text-xl font-semibold text-brand-950 active:bg-brand-50 disabled:border-slate-200 disabled:text-slate-300"
    >
      {children}
    </button>
  );
}

function TankList({ tanks, item, onChange }: { tanks: Tank[]; item: PriceItem; onChange: (t: Tank[]) => void }) {
  const update = (i: number, patch: Partial<Tank>) => onChange(tanks.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  return (
    <section className="mt-5">
      <h2 className="section-label pb-2">Your tanks</h2>
      <div className="sheet -mx-4 divide-y divide-brand-950/[0.07] px-4">
        {tanks.map((t, i) => (
          <div key={i} className="space-y-4 py-4">
            <div className="flex items-center justify-between">
              <p className="font-semibold text-slate-900">Tank {i + 1}</p>
              <p className="text-sm font-semibold tabular-nums text-slate-700">
                {money(item.price * Math.max(1, Math.ceil(t.capacity_litres / (item.per_litres ?? 1000))))}
              </p>
            </div>
            <Chips
              label="Size"
              value={String(t.capacity_litres)}
              options={TANK_SIZES.map((n) => [String(n), `${n.toLocaleString("en-IN")} L`])}
              onChange={(v) => update(i, { capacity_litres: Number(v) })}
            />
            <Chips label="Type" value={t.tank_type} options={[["synthetic", "Plastic (Sintex)"], ["concrete", "Concrete / cement"]]} onChange={(v) => update(i, { tank_type: v as Tank["tank_type"] })} />
            <Chips
              label="Where is it?"
              value={t.location_on_site}
              options={[["overhead", "Overhead / terrace"], ["underground", "Underground (sump)"], ["ground", "Ground level"]]}
              onChange={(v) => update(i, { location_on_site: v as Tank["location_on_site"] })}
            />
            {t.location_on_site === "overhead" ? (
              <Chips
                label="On a stand or on the terrace floor?"
                value={t.tank_mounting ?? "terrace"}
                options={[["terrace", "Terrace floor"], ["stand", "On a stand"]]}
                onChange={(v) => update(i, { tank_mounting: v as Tank["tank_mounting"] })}
              />
            ) : null}
            {tanks.length > 1 ? (
              <button type="button" className="tap text-sm font-semibold text-danger-700" onClick={() => onChange(tanks.filter((_, j) => j !== i))}>
                Remove tank {i + 1}
              </button>
            ) : null}
          </div>
        ))}
        {tanks.length < item.max ? (
          <div className="py-3">
            <button
              type="button"
              className={outlineBtn}
              onClick={() => onChange([...tanks, { capacity_litres: 1000, tank_type: "synthetic", location_on_site: "overhead", tank_mounting: "terrace" }])}
            >
              + Add another tank
            </button>
          </div>
        ) : null}
      </div>
      <p className="mt-2 text-sm text-slate-600">
        {money(item.price)} for each {(item.per_litres ?? 1000).toLocaleString("en-IN")} L. The crew checks the size on site.
      </p>
    </section>
  );
}

function Chips({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-slate-700">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, text]) => {
          const on = v === value;
          return (
            <button
              key={v}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(v)}
              className={`min-h-11 rounded-lg px-3.5 text-sm font-semibold tabular-nums ${
                on ? "bg-brand-950 text-white" : "border border-brand-950/15 bg-white text-slate-800 active:bg-brand-50"
              }`}
            >
              {text}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/* --------------------------------------------------------------------- slot */

function SlotPicker({
  serviceKey,
  day,
  slot,
  onDay,
  onSlot,
}: {
  serviceKey: string;
  day: string | null;
  slot: FreeSlot | null;
  onDay: (d: string) => void;
  onSlot: (s: FreeSlot) => void;
}) {
  const [slots, setSlots] = useState<FreeSlot[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    customerBrowserClient()
      .rpc("app_free_slots", { p_service_key: serviceKey })
      .then(({ data, error }: { data: unknown; error: unknown }) => {
        if (!live) return;
        if (error) setErr("Could not load slots. Check your connection.");
        else setSlots(((data ?? []) as FreeSlot[]).filter((x) => x.free > 0));
      });
    return () => {
      live = false;
    };
  }, [serviceKey]);

  const days = useMemo(() => [...new Set((slots ?? []).map((x) => x.day))], [slots]);
  const shownDay = day && days.includes(day) ? day : days[0] ?? null;
  const daySlots = (slots ?? []).filter((x) => x.day === shownDay);

  if (err) return <p className="mt-4 rounded-lg bg-danger-50 p-3 text-sm text-danger-700">{err}</p>;
  if (!slots) return <p className="mt-6 text-center text-slate-500">Finding free slots…</p>;
  if (!days.length) {
    return (
      <div className="sheet -mx-4 mt-4 px-4 py-6 text-center">
        <p className="font-semibold text-slate-900">No free slots right now</p>
        <p className="mt-1 text-sm text-slate-600">All crews are booked for the next two weeks. Please check again tomorrow.</p>
      </div>
    );
  }

  return (
    <>
      <section className="mt-4">
        <h2 className="section-label pb-2">Day</h2>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="radiogroup" aria-label="Day">
          {days.map((d) => {
            const on = d === shownDay;
            const dt = new Date(`${d}T00:00:00+05:30`);
            return (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={dateOnlyLabel(d)}
                onClick={() => onDay(d)}
                className={`flex min-h-16 w-16 shrink-0 flex-col items-center justify-center rounded-lg ${
                  on ? "bg-brand-950 text-white" : "border border-brand-950/15 bg-white text-slate-800"
                }`}
              >
                <span className="text-xs font-medium">{dt.toLocaleDateString("en-IN", { weekday: "short", timeZone: "Asia/Kolkata" })}</span>
                <span className="text-lg font-semibold tabular-nums">{dt.toLocaleDateString("en-IN", { day: "numeric", timeZone: "Asia/Kolkata" })}</span>
                <span className="text-[11px]">{dt.toLocaleDateString("en-IN", { month: "short", timeZone: "Asia/Kolkata" })}</span>
              </button>
            );
          })}
        </div>
      </section>
      <section className="mt-5">
        <h2 className="section-label pb-2">Free slots · {shownDay ? dateOnlyLabel(shownDay) : ""}</h2>
        <div className="sheet -mx-4 divide-y divide-brand-950/[0.07] px-4" role="radiogroup" aria-label="Time slot">
          {daySlots.map((x) => {
            const on = slot?.day === x.day && slot.slot_key === x.slot_key;
            return (
              <button
                key={x.slot_key}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={x.label}
                onClick={() => onSlot(x)}
                className="flex min-h-14 w-full items-center gap-3 text-left active:bg-slate-50"
              >
                <span className={`flex size-5 items-center justify-center rounded-full border-2 ${on ? "border-brand-950" : "border-slate-300"}`}>
                  {on ? <span className="size-2.5 rounded-full bg-brand-950" /> : null}
                </span>
                <span className="flex-1 font-semibold tabular-nums text-slate-900">{x.label}</span>
                {x.free <= 1 ? <span className="text-xs font-semibold text-warn-700">Last one</span> : null}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-sm text-slate-600">The crew arrives within the slot. Most jobs take 1–2 hours.</p>
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ address */

function AddressStep({
  addresses,
  addressId,
  pin,
  newAddress,
  onPick,
  onPin,
  onNew,
}: {
  addresses: SavedAddress[];
  addressId: string | null;
  pin: { lat: number; lng: number } | null;
  newAddress: NewAddress;
  onPick: (id: string | null) => void;
  onPin: (p: { lat: number; lng: number }) => void;
  onNew: (a: NewAddress) => void;
}) {
  return (
    <>
      {addresses.length ? (
        <section className="mt-4">
          <h2 className="section-label pb-2">Saved addresses</h2>
          <div className="sheet -mx-4 divide-y divide-brand-950/[0.07] px-4" role="radiogroup" aria-label="Address">
            {[...addresses.map((a) => ({ id: a.id as string | null, title: a.label, line: a.address_line })), { id: null, title: "A new address", line: "Drop a pin on the map" }].map((a) => {
              const on = a.id === addressId;
              return (
                <button
                  key={a.id ?? "new"}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onPick(a.id)}
                  className="flex min-h-16 w-full items-center gap-3 py-3 text-left active:bg-slate-50"
                >
                  <span className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-brand-950" : "border-slate-300"}`}>
                    {on ? <span className="size-2.5 rounded-full bg-brand-950" /> : null}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold text-slate-900">{a.title}</span>
                    <span className="block truncate text-sm text-slate-600">{a.line}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {addressId === null ? (
        <section className="mt-5">
          <h2 className="section-label pb-2">Where should the crew come?</h2>
          <div className="sheet -mx-4 space-y-4 px-4 py-4">
            <MapPin value={pin} onChange={onPin} height={280} />
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700">House / flat number, building, street</span>
              <input
                className={inputCls}
                autoComplete="street-address"
                value={newAddress.address_line}
                onChange={(e) => onNew({ ...newAddress, address_line: e.target.value })}
                aria-label="House, building and street"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700">Landmark (optional)</span>
              <input className={inputCls} value={newAddress.landmark} onChange={(e) => onNew({ ...newAddress, landmark: e.target.value })} aria-label="Landmark" />
            </label>
            <label className="flex min-h-12 items-center gap-3">
              <input
                type="checkbox"
                className="size-5 accent-brand-950"
                checked={newAddress.save}
                onChange={(e) => onNew({ ...newAddress, save: e.target.checked })}
              />
              <span className="text-[0.9375rem] text-slate-800">Save this address as</span>
              <input
                className="h-10 w-28 rounded-lg bg-slate-50 px-3 text-base ring-2 ring-slate-200 outline-none focus:ring-brand-600"
                value={newAddress.label}
                maxLength={30}
                onChange={(e) => onNew({ ...newAddress, label: e.target.value })}
                aria-label="Address name"
              />
            </label>
          </div>
        </section>
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------------- review */

function Review({
  service,
  state,
  addresses,
  customerName,
  onlinePayment,
  set,
  busy,
  error,
  onConfirm,
}: {
  service: AppService;
  state: State;
  addresses: SavedAddress[];
  customerName: string;
  onlinePayment: boolean;
  set: (p: Partial<State>) => void;
  busy: boolean;
  error: string | null;
  onConfirm: (q: Quote) => void;
}) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [codeInput, setCodeInput] = useState(state.code);
  const [qErr, setQErr] = useState<string | null>(null);

  const fetchQuote = useCallback(
    async (code: string) => {
      const { data, error } = await customerBrowserClient().rpc("app_quote", {
        p_service_key: service.service_key,
        p_answers: state.answers,
        p_code: code || null,
      });
      if (error) {
        setQErr(error.message);
        return;
      }
      setQErr(null);
      setQuote(data as Quote);
    },
    [service.service_key, state.answers],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the server's price for what was chosen
    void fetchQuote(state.code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addr = state.addressId ? addresses.find((a) => a.id === state.addressId) : null;
  const addressLine = addr ? addr.address_line : state.newAddress.address_line;

  return (
    <>
      <section className="mt-4">
        <h2 className="section-label pb-2">Your booking</h2>
        <div className="sheet -mx-4 divide-y divide-brand-950/[0.07] px-4">
          <Row k="Service" v={service.title} />
          <Row k="When" v={state.slot ? `${dateOnlyLabel(state.slot.day)}, ${state.slot.label}` : "—"} />
          <Row k="Where" v={addressLine} />
          <Row k="Name" v={customerName} />
        </div>
      </section>

      <section className="mt-5">
        <h2 className="section-label pb-2">Offer or referral code</h2>
        <div className="sheet -mx-4 px-4 py-4">
          <div className="flex gap-2">
            <input
              className={`${inputCls} uppercase`}
              placeholder="e.g. FIRST100"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
              aria-label="Offer or referral code"
            />
            <button
              type="button"
              className="min-h-12 shrink-0 rounded-lg border border-brand-950/15 px-4 font-semibold text-brand-950 active:bg-brand-50 disabled:opacity-50"
              disabled={!codeInput}
              onClick={async () => {
                set({ code: codeInput });
                await fetchQuote(codeInput);
              }}
            >
              Apply
            </button>
          </div>
          {quote?.code.message ? (
            <p className={`mt-2 text-sm font-medium ${quote.code.ok ? "text-ok-700" : "text-danger-700"}`}>{quote.code.message}</p>
          ) : null}
        </div>
      </section>

      <section className="mt-5">
        <h2 className="section-label pb-2">Bill</h2>
        <div className="sheet -mx-4 px-4 py-3">
          {qErr ? <p className="py-2 text-sm text-danger-700">{qErr}</p> : null}
          {!quote ? (
            <p className="py-2 text-slate-500">Working out the price…</p>
          ) : (
            <>
              {quote.lines.map((l) => (
                <div key={l.key} className="flex min-h-10 items-center justify-between text-[0.9375rem] text-slate-700">
                  <span>{l.label} · {plural(l.qty, l.unit)}</span>
                  <span className="tabular-nums">{money(l.amount)}</span>
                </div>
              ))}
              {quote.charge > quote.subtotal ? <BillRow k="Minimum charge applied" v={money(quote.charge)} /> : null}
              {quote.discount > 0 ? <BillRow k={`Discount (${quote.code.code})`} v={`− ${money(quote.discount)}`} tone="ok" /> : null}
              <div className="mt-1 flex min-h-12 items-center justify-between border-t border-brand-950/[0.07] pt-2">
                <span className="font-semibold text-slate-900">To pay</span>
                <span className="text-xl font-semibold tabular-nums text-slate-950">{money(quote.total)}</span>
              </div>
            </>
          )}
        </div>
      </section>

      <section className="mt-5">
        <h2 className="section-label pb-2">How do you want to pay?</h2>
        <div className="sheet -mx-4 divide-y divide-brand-950/[0.07] px-4" role="radiogroup" aria-label="Payment">
          {(
            [
              onlinePayment ? (["online", "Pay now", "UPI, cards or netbanking. Paid and done."] as const) : null,
              ["after", "Pay after the service", "UPI or cash to the crew once the job is done."] as const,
            ].filter(Boolean) as (readonly ["online" | "after", string, string])[]
          ).map(([v, title, sub]) => {
            const on = state.payMode === v;
            return (
              <button key={v} type="button" role="radio" aria-checked={on} onClick={() => set({ payMode: v })} className="flex min-h-16 w-full items-center gap-3 py-3 text-left">
                <span className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-brand-950" : "border-slate-300"}`}>
                  {on ? <span className="size-2.5 rounded-full bg-brand-950" /> : null}
                </span>
                <span>
                  <span className="block font-semibold text-slate-900">{title}</span>
                  <span className="block text-sm text-slate-600">{sub}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-5">
        <h2 className="section-label pb-2">Anything the crew should know?</h2>
        <div className="sheet -mx-4 px-4 py-4">
          <textarea
            className={`${inputCls} min-h-20`}
            maxLength={500}
            placeholder="e.g. Gate code, parking, which floor"
            value={state.note}
            onChange={(e) => set({ note: e.target.value })}
            aria-label="Note for the crew"
          />
        </div>
      </section>

      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-danger-50 px-3 py-2.5 text-sm font-medium text-danger-700">
          {error}
        </p>
      ) : null}

      <div className="sticky bottom-0 z-30 -mx-4 mt-5 border-t border-brand-950/10 bg-white px-4 pb-[calc(var(--safe-bottom)+0.75rem)] pt-3 shadow-[0_-4px_16px_rgb(11_53_50/0.06)]">
        <button className={primaryBtn} disabled={!quote || busy || !state.slot} onClick={() => quote && onConfirm(quote)}>
          {busy
            ? "Booking…"
            : quote
              ? state.payMode === "online"
                ? `Book and pay ${money(quote.total)}`
                : `Confirm booking · ${money(quote.total)}`
              : "Confirm booking"}
        </button>
      </div>
    </>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex min-h-12 items-start justify-between gap-4 py-3">
      <span className="text-slate-600">{k}</span>
      <span className="text-right font-semibold text-slate-900">{v}</span>
    </div>
  );
}

function BillRow({ k, v, tone }: { k: string; v: string; tone?: "ok" }) {
  return (
    <div className={`flex min-h-10 items-center justify-between text-[0.9375rem] ${tone === "ok" ? "text-ok-700" : "text-slate-700"}`}>
      <span>{k}</span>
      <span className="tabular-nums">{v}</span>
    </div>
  );
}
