"use client";

import { createBrowserClient } from "@supabase/ssr";
import { CUSTOMER_COOKIE } from "./constants";

let client: ReturnType<typeof createBrowserClient> | null = null;

/** The signed-in customer, in the browser. Same cookie as the server side. */
export function customerBrowserClient() {
  client ??= createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookieOptions: { name: CUSTOMER_COOKIE },
  });
  return client;
}
