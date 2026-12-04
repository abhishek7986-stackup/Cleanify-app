import { NextResponse, type NextRequest } from "next/server";
import { activeGateway } from "@/lib/book/gateway";
import { createCustomerClient, getCustomer } from "@/lib/book/server";
import { createAdminClient } from "@/lib/supabase/server";
import type { MyBooking } from "@/lib/book/types";

export async function POST(request: NextRequest) {
  const customer = await getCustomer();
  if (!customer) return NextResponse.json({ error: "Sign in again" }, { status: 401 });
  const gateway = activeGateway();
  if (!gateway) return NextResponse.json({ error: "Online payment is not available. Pay after the service." }, { status: 503 });

  const { booking_id } = (await request.json().catch(() => ({}))) as { booking_id?: string };
  const sb = await createCustomerClient();
  const { data } = await sb.rpc("app_my_bookings", { p_booking_id: booking_id });
  const booking = ((data ?? []) as MyBooking[])[0];
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  if (booking.pay_status === "paid") return NextResponse.json({ error: "This booking is already paid" }, { status: 409 });
  if (booking.job_status === "CANCELLED" || booking.payment_marked) {
    return NextResponse.json({ error: "Nothing to pay on this booking" }, { status: 409 });
  }

  try {
    const { orderId, checkout } = await gateway.createOrder({
      bookingId: booking.id,
      bookingNumber: booking.booking_number,
      amount: Number(booking.total),
      phone: customer.phone,
      name: customer.name ?? "",
    });
    const admin = createAdminClient();
    const { error } = await admin.from("booking_payments" as never).insert({
      booking_id: booking.id,
      gateway: gateway.name,
      gateway_order_id: orderId,
      amount: booking.total,
    } as never);
    if (error) throw error;
    return NextResponse.json({ gateway: gateway.name, checkout });
  } catch {
    return NextResponse.json({ error: "Could not start the payment. Try again." }, { status: 502 });
  }
}
