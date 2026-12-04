import { NextResponse, type NextRequest } from "next/server";
import { gatewayByName } from "@/lib/book/gateway";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * The gateway tells the server directly, so a customer who closes the app
 * mid-payment is still marked paid. Point the gateway's webhook at
 * /api/book/pay/webhook/<gateway>.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/book/pay/webhook/[gateway]">) {
  const { gateway: name } = await ctx.params;
  const gateway = gatewayByName(name);
  if (!gateway) return NextResponse.json({ error: "unknown gateway" }, { status: 404 });
  const raw = await request.text();
  let paid: ReturnType<typeof gateway.verifyWebhook>;
  try {
    paid = gateway.verifyWebhook(raw, request.headers);
  } catch {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }
  if (!paid) return NextResponse.json({ ok: true, ignored: true });

  const { error } = await createAdminClient().rpc("app_mark_booking_paid" as never, {
    p_gateway: gateway.name,
    p_order_id: paid.orderId,
    p_payment_id: paid.paymentId,
    p_amount: paid.amount,
  } as never);
  // 200 even for an order we do not know, or the gateway retries for days.
  return NextResponse.json({ ok: !error });
}
