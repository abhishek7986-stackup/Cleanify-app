import { BookShell } from "../_ui/BookShell";
import { AccountForms } from "./AccountForms";
import { createCustomerClient, requireCustomer } from "@/lib/book/server";
import { bookingSettings, savedAddresses } from "@/lib/book/data";

export const metadata = { title: "Account" };
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const customer = await requireCustomer("/book/account");
  const sb = await createCustomerClient();
  const [addresses, settings, rewardsRes] = await Promise.all([
    savedAddresses(),
    bookingSettings(),
    sb.from("offers").select("code, value, valid_to, is_active").eq("owner_customer_id", customer.id).order("created_at", { ascending: false }),
  ]);
  return (
    <BookShell title="Account" subtitle={customer.phone}>
      <AccountForms
        name={customer.name ?? ""}
        referralCode={customer.referral_code ?? ""}
        referral={settings.referral}
        addresses={addresses}
        rewards={(rewardsRes.data ?? []) as { code: string; value: number; valid_to: string | null; is_active: boolean }[]}
        supportPhone={settings.supportPhone}
      />
    </BookShell>
  );
}
