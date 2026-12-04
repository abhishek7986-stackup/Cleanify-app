import { notFound } from "next/navigation";
import { BookShell } from "../../_ui/BookShell";
import { TestPay } from "./TestPay";
import { activeGateway } from "@/lib/book/gateway";
import { requireCustomer } from "@/lib/book/server";

export const metadata = { title: "Test payment" };
// The gateway is read from the environment at request time, not at build.
export const dynamic = "force-dynamic";

/** The fake gateway's page (PAYMENT_GATEWAY=test). Never reachable otherwise. */
export default async function TestPayPage(props: PageProps<"/book/pay/test">) {
  if (activeGateway()?.name !== "test") notFound();
  const sp = await props.searchParams;
  const order = typeof sp.order === "string" ? sp.order : "";
  const booking = typeof sp.booking === "string" ? sp.booking : "";
  await requireCustomer(`/book/bookings/${booking}`);
  return (
    <BookShell title="Test UPI payment" subtitle="Test mode · no money moves" tabs={false}>
      <TestPay order={order} booking={booking} />
    </BookShell>
  );
}
