"use client";

type Checkout =
  | { kind: "redirect"; url: string }
  | {
      kind: "razorpay";
      key: string;
      order_id: string;
      amount: number;
      currency: string;
      name: string;
      description: string;
      prefill: { contact: string; name: string };
    };

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open(): void; on(evt: string, cb: () => void): void };
  }
}

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load the payment page. Check your connection."));
    document.body.appendChild(s);
  });
}

/**
 * Starts paying for a booking with whichever gateway the server has. Resolves
 * true once the server has recorded the payment, false if the customer closed
 * the gateway; a redirecting gateway navigates away instead.
 */
export async function payForBooking(bookingId: string): Promise<boolean> {
  const res = await fetch("/api/book/pay/create", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ booking_id: bookingId }),
  });
  const json = (await res.json().catch(() => ({}))) as { gateway?: string; checkout?: Checkout; error?: string };
  if (!res.ok || !json.checkout) throw new Error(json.error ?? "Could not start the payment");

  const checkout = json.checkout;
  if (checkout.kind === "redirect") {
    window.location.href = `${checkout.url}&booking=${bookingId}`;
    return new Promise(() => {});
  }

  await loadScript("https://checkout.razorpay.com/v1/checkout.js");
  return new Promise<boolean>((resolve, reject) => {
    const rzp = new window.Razorpay!({
      ...checkout,
      theme: { color: "#0b3532" },
      config: { display: { preferences: { show_default_blocks: true } } },
      modal: { ondismiss: () => resolve(false) },
      handler: async (r: Record<string, string>) => {
        const v = await fetch("/api/book/pay/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ gateway: "razorpay", ...r }),
        });
        if (v.ok) resolve(true);
        else reject(new Error(((await v.json().catch(() => ({}))) as { error?: string }).error ?? "Payment not recorded"));
      },
    });
    rzp.open();
  });
}
