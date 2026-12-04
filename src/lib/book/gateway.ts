import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * "Pay now" goes through a payment gateway. The owner has not chosen one yet,
 * so the gateway is picked by env and every gateway fits the same shape:
 *
 *   PAYMENT_GATEWAY=razorpay   RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET
 *   PAYMENT_GATEWAY=test       a fake UPI page that says paid or failed; never in
 *                              production unless PAYMENT_TEST_MODE_ALLOWED=1
 *   (unset)                    "Pay now" is hidden; customers pay after the service
 *
 * Adding Cashfree, PhonePe or Paytm means one more object with these methods.
 * The money is marked paid only by the server, after the gateway's signature
 * checks out (app_mark_booking_paid, service role only).
 */

export type Checkout =
  | {
      kind: "razorpay";
      key: string;
      order_id: string;
      amount: number; // paise
      currency: "INR";
      name: string;
      description: string;
      prefill: { contact: string; name: string };
    }
  | { kind: "redirect"; url: string };

export type OrderArgs = { bookingId: string; bookingNumber: string; amount: number; phone: string; name: string };

export interface Gateway {
  name: string;
  createOrder(args: OrderArgs): Promise<{ orderId: string; checkout: Checkout }>;
  /** What the browser sends back after paying. Throws if it does not check out. */
  verifyReturn(body: Record<string, string>): Promise<{ orderId: string; paymentId: string }>;
  /** The gateway's server-to-server notice. Null when it is not a payment. */
  verifyWebhook(raw: string, headers: Headers): { orderId: string; paymentId: string; amount: number } | null;
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const razorpay: Gateway = {
  name: "razorpay",
  async createOrder({ bookingId, bookingNumber, amount, phone, name }) {
    const key = process.env.RAZORPAY_KEY_ID ?? "";
    const secret = process.env.RAZORPAY_KEY_SECRET ?? "";
    const res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        amount: Math.round(amount * 100),
        currency: "INR",
        receipt: bookingNumber,
        notes: { booking_id: bookingId },
      }),
    });
    if (!res.ok) throw new Error("The payment gateway did not respond. Try again.");
    const order = (await res.json()) as { id: string; amount: number };
    return {
      orderId: order.id,
      checkout: {
        kind: "razorpay",
        key,
        order_id: order.id,
        amount: order.amount,
        currency: "INR",
        name: "Cleanify",
        description: bookingNumber,
        prefill: { contact: phone, name },
      },
    };
  },
  async verifyReturn(body) {
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: sig } = body;
    if (!orderId || !paymentId || !sig) throw new Error("Payment details missing");
    const expected = createHmac("sha256", process.env.RAZORPAY_KEY_SECRET ?? "")
      .update(`${orderId}|${paymentId}`)
      .digest("hex");
    if (!safeEqual(expected, sig)) throw new Error("Payment could not be verified");
    return { orderId, paymentId };
  },
  verifyWebhook(raw, headers) {
    const sig = headers.get("x-razorpay-signature") ?? "";
    const expected = createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET ?? "").update(raw).digest("hex");
    if (!process.env.RAZORPAY_WEBHOOK_SECRET || !safeEqual(expected, sig)) throw new Error("Bad signature");
    const evt = JSON.parse(raw) as {
      event: string;
      payload?: { payment?: { entity?: { id: string; order_id: string; amount: number } } };
    };
    const p = evt.payload?.payment?.entity;
    if (!p || !["payment.captured", "order.paid"].includes(evt.event)) return null;
    return { orderId: p.order_id, paymentId: p.id, amount: p.amount / 100 };
  },
};

const test: Gateway = {
  name: "test",
  async createOrder() {
    const orderId = `test_${randomBytes(8).toString("hex")}`;
    return { orderId, checkout: { kind: "redirect", url: `/book/pay/test?order=${orderId}` } };
  },
  async verifyReturn(body) {
    if (!body.order_id) throw new Error("Payment details missing");
    if (body.outcome !== "success") throw new Error("The payment did not go through");
    return { orderId: body.order_id, paymentId: `testpay_${randomBytes(6).toString("hex")}` };
  },
  verifyWebhook() {
    return null;
  },
};

export function activeGateway(): Gateway | null {
  switch (process.env.PAYMENT_GATEWAY) {
    case "razorpay":
      return process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET ? razorpay : null;
    case "test":
      return process.env.NODE_ENV !== "production" || process.env.PAYMENT_TEST_MODE_ALLOWED === "1" ? test : null;
    default:
      return null;
  }
}

export function gatewayByName(name: string): Gateway | null {
  const g = activeGateway();
  return g && g.name === name ? g : null;
}
