import { NextResponse, type NextRequest } from "next/server";
import { gatewayByName } from "@/lib/book/gateway";
import { getCustomer } from "@/lib/book/server";
import { createAdminClient } from "@/lib/supabase/server";

/** The browser's word that it paid, checked against the gateway's signature. */
export async function POST(request: NextRequest) {
  if (!(await getCustomer())) return NextResponse.json({ error: "Sign in again" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as Record<string, string>;
  const gateway = gatewayByName(body.gateway ?? "");
  if (!gateway) return NextResponse.json({ error: "Unknown payment method" }, { status: 400 });

  let ids: { orderId: string; paymentId: string };
  try {
    ids = await gateway.verifyReturn(body);
  } catch (e) {
    const admin = createAdminClient();
    if (body.order_id || body.razorpay_order_id) {
      await admin
        .from("booking_payments" as never)
        .update({ status: "failed" } as never)
        .eq("gateway", gateway.name)
        .eq("gateway_order_id", body.order_id ?? body.razorpay_order_id)
        .eq("status", "created");
    }
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("app_mark_booking_paid" as never, {
    p_gateway: gateway.name,
    p_order_id: ids.orderId,
    p_payment_id: ids.paymentId,
    p_amount: null,
  } as never);
  if (error) return NextResponse.json({ error: "Payment received but not recorded. Call us." }, { status: 500 });
  return NextResponse.json({ ok: true, booking_id: (data as { id: string }).id });
}
