import { NextResponse, type NextRequest } from "next/server";
import { normaliseIndianMobile } from "@/lib/book/constants";
import { OtpError, sendOtp } from "@/lib/book/otp";

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { phone?: string };
  const phone = normaliseIndianMobile(body.phone ?? "");
  if (!phone) return NextResponse.json({ error: "Enter a 10-digit Indian mobile number" }, { status: 400 });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  try {
    await sendOtp(phone, ip);
    return NextResponse.json({ ok: true, phone });
  } catch (e) {
    const err = e instanceof OtpError ? e : new OtpError("Could not send the code. Try again.", 500);
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
