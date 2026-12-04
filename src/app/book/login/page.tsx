import { redirect } from "next/navigation";
import { BookShell } from "../_ui/BookShell";
import { LoginForm } from "./LoginForm";
import { getCustomer } from "@/lib/book/server";

export const metadata = { title: "Sign in" };

function safeNext(raw: unknown) {
  const n = typeof raw === "string" ? raw : "";
  return n.startsWith("/book") && !n.startsWith("//") ? n : "/book";
}

export default async function BookLogin(props: PageProps<"/book/login">) {
  const sp = await props.searchParams;
  const next = safeNext(sp.next);
  const customer = await getCustomer();
  if (customer?.name) redirect(next);
  return (
    <BookShell title="Sign in" subtitle="With your mobile number" back="/book" tabs={false}>
      <LoginForm next={next} askNameOnly={Boolean(customer && !customer.name)} />
    </BookShell>
  );
}
