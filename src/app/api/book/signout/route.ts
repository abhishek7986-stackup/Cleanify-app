import { NextResponse } from "next/server";
import { createCustomerClient } from "@/lib/book/server";

export async function POST() {
  const sb = await createCustomerClient();
  await sb.auth.signOut({ scope: "local" });
  return NextResponse.json({ ok: true });
}
