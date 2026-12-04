import { NextResponse, type NextRequest } from "next/server";
import { customerEmail, normaliseIndianMobile } from "@/lib/book/constants";
import { checkOtp, OtpError } from "@/lib/book/otp";
import { createAdminClient } from "@/lib/supabase/server";
import { createCustomerClient } from "@/lib/book/server";

/**
 * A correct code opens a Supabase session for the customer: the server asks
 * Supabase for a one-time sign-in link for the customer's account (created on
 * first sign-in) and redeems it straight away. No email is ever sent; the
 * account's email address is synthetic.
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { phone?: string; code?: string };
  const phone = normaliseIndianMobile(body.phone ?? "");
  if (!phone || !/^\d{6}$/.test(body.code ?? "")) {
    return NextResponse.json({ error: "Enter the 6-digit code" }, { status: 400 });
  }
  try {
    await checkOtp(phone, body.code!);
  } catch (e) {
    const err = e instanceof OtpError ? e : new OtpError("Could not check the code", 500);
    return NextResponse.json({ error: err.message }, { status: err.status });
  }

  const admin = createAdminClient();
  const email = customerEmail(phone);
  const { data: link, error: linkErr } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
    options: { data: { customer: true } },
  });
  if (linkErr || !link?.properties?.hashed_token || !link.user) {
    // A new number: create the account, then ask again.
    const { error: createErr } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { customer: true },
    });
    if (createErr && !/already/i.test(createErr.message)) {
      console.error("[book/otp] createUser", createErr.message);
      return NextResponse.json({ error: "Could not sign you in. Try again." }, { status: 500 });
    }
    return finish(phone, await admin.auth.admin.generateLink({ type: "magiclink", email }));
  }
  return finish(phone, { data: link, error: null });
}

async function finish(
  phone: string,
  res: Awaited<ReturnType<ReturnType<typeof createAdminClient>["auth"]["admin"]["generateLink"]>>,
) {
  const token = res.data?.properties?.hashed_token;
  const userId = res.data?.user?.id;
  if (!token || !userId) {
    console.error("[book/otp] generateLink", res.error?.message);
    return NextResponse.json({ error: "Could not sign you in. Try again." }, { status: 500 });
  }

  const admin = createAdminClient();
  // Staff accounts never become customers: a staff login has a profile.
  const { data: staff } = await admin.from("profiles").select("id").eq("id", userId).maybeSingle();
  if (staff) return NextResponse.json({ error: "This number belongs to a staff login." }, { status: 409 });

  const { error: upErr } = await admin
    .from("customers" as never)
    .upsert({ id: userId, phone } as never, { onConflict: "id", ignoreDuplicates: true });
  if (upErr) console.error("[book/otp] customers", upErr.message);
  if (upErr) return NextResponse.json({ error: "Could not sign you in. Try again." }, { status: 500 });

  const sb = await createCustomerClient();
  // A brand-new account gets a "signup" link, an existing one a "magiclink".
  const type = (res.data?.properties?.verification_type ?? "magiclink") as "magiclink" | "signup" | "email";
  const { error } = await sb.auth.verifyOtp({ type, token_hash: token });
  if (error) {
    console.error("[book/otp] verifyOtp", error.message);
    return NextResponse.json({ error: "Could not sign you in. Try again." }, { status: 500 });
  }

  const { data: me } = await sb.from("customers").select("name").eq("id", userId).maybeSingle();
  return NextResponse.json({ ok: true, needsName: !me?.name });
}
