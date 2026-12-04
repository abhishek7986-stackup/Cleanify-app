import { notFound } from "next/navigation";
import { BookingFlow } from "./BookingFlow";
import { getCustomer } from "@/lib/book/server";
import { bookingSettings, getAppService, savedAddresses } from "@/lib/book/data";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/book/s/[key]">) {
  const { key } = await props.params;
  const s = await getAppService(key);
  return { title: s ? `${s.title} cleaning` : "Book" };
}

export default async function ServicePage(props: PageProps<"/book/s/[key]">) {
  const { key } = await props.params;
  const sp = await props.searchParams;
  const service = await getAppService(key);
  if (!service) notFound();
  const [customer, settings] = await Promise.all([getCustomer(), bookingSettings()]);
  const addresses = customer ? await savedAddresses() : [];
  return (
    <BookingFlow
      service={service}
      signedIn={Boolean(customer?.name)}
      customerName={customer?.name ?? ""}
      addresses={addresses}
      onlinePayment={settings.onlinePayment}
      resumeStep={typeof sp.step === "string" ? sp.step : null}
    />
  );
}
