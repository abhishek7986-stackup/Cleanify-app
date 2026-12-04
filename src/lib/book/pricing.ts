import type { Answers, Pricing } from "./types";

/**
 * The live price shown while the customer picks quantities. The database's
 * app_quote() works out the same figure and is the one that is charged; keep
 * the two in step.
 */
export function localQuote(pricing: Pricing, answers: Answers) {
  let subtotal = 0;
  const lines: { label: string; qty: number; amount: number; unit: string; price: number }[] = [];
  for (const item of pricing.items) {
    let qty: number;
    let amount: number;
    if (item.per_litres) {
      const tanks = answers.tanks ?? [];
      qty = tanks.length;
      amount = tanks.reduce((n, t) => n + item.price * Math.max(1, Math.ceil(t.capacity_litres / item.per_litres!)), 0);
    } else {
      qty = answers.qty[item.key] ?? 0;
      amount = qty * item.price;
    }
    if (qty > 0) lines.push({ label: item.label, qty, amount, unit: item.unit, price: item.price });
    subtotal += amount;
  }
  const charge = subtotal > 0 ? Math.max(subtotal, pricing.min_charge || 0) : 0;
  return { lines, subtotal, charge, minApplied: charge > subtotal };
}

export function defaultAnswers(pricing: Pricing): Answers {
  const qty: Record<string, number> = {};
  const answers: Answers = { qty };
  for (const item of pricing.items) {
    if (item.per_litres) {
      answers.tanks = [{ capacity_litres: 1000, tank_type: "synthetic", location_on_site: "overhead", tank_mounting: "terrace" }];
    } else {
      qty[item.key] = item.default ?? item.min;
    }
  }
  return answers;
}

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
export const money = (n: number | string | null | undefined) => `₹${inr.format(Number(n ?? 0))}`;

export function plural(n: number, unit: string) {
  if (unit === "sq ft") return `${n} sq ft`;
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}
