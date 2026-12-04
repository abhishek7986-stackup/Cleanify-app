import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createServerClient } from "@supabase/ssr";
import { CUSTOMER_COOKIE } from "./constants";
import type { Customer } from "./types";

/**
 * Supabase client acting as the signed-in CUSTOMER (own cookie). Untyped: the
 * customer side talks to the database almost only through app_* functions,
 * whose results are typed in ./types.
 */
export async function createCustomerClient() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookieOptions: { name: CUSTOMER_COOKIE },
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Server Components cannot set cookies; the proxy refreshes them.
        }
      },
    },
  });
}

export const getCustomerId = cache(async (): Promise<string | null> => {
  const sb = await createCustomerClient();
  const { data } = await sb.auth.getClaims();
  return (data?.claims?.sub as string | undefined) ?? null;
});

export const getCustomer = cache(async (): Promise<Customer | null> => {
  const id = await getCustomerId();
  if (!id) return null;
  const sb = await createCustomerClient();
  const { data } = await sb.from("customers").select("id, phone, name, referral_code").eq("id", id).maybeSingle();
  return (data as Customer | null) ?? null;
});

export async function requireCustomer(next: string): Promise<Customer> {
  const c = await getCustomer();
  if (!c) redirect(`/book/login?next=${encodeURIComponent(next)}`);
  return c;
}
