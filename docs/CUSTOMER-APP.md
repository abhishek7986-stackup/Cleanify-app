# Cleanify customer booking app (v1)

Customers book single-area cleaning at **`/book`**. Each booking becomes an
ordinary job in Cleanify Operations (`source = app`, status DRAFT until the
office assigns a crew), so nobody retypes anything.

It lives in this repository and is served by the same Next.js server, but it
is a separate installable app: its own manifest (`/book/manifest.webmanifest`,
scope `/book/`), its own service worker (`/book/sw.js`) and its own session
cookie (`sb-cleanify-customer`), so a staff login and a customer login never
replace each other. On the customer domain (`CUSTOMER_HOST`, e.g.
`book.cleanify.in`) every other page redirects to `/book`.

## Screens

| Customer | Path |
|---|---|
| Home: the 8 services with "from" prices, upcoming bookings | `/book` |
| Service: quantity (tanks with size/type/where, seats, sq ft, panels, fans and lights, bathrooms), live price → free slot → address with map pin or a saved one → code, pay now or after → confirm | `/book/s/<service>` |
| Sign in: mobile number → 6-digit SMS code → name (first time) | `/book/login` |
| Booking: confirmation, status, crew name (phone on the day), before/after photos when done, pay now, rating, Google review link | `/book/bookings/<id>` |
| My bookings | `/book/bookings` |
| Account: name, referral code (WhatsApp share), reward codes, saved addresses, sign out | `/book/account` |

Browsing and choosing a slot need no sign-in; it is asked for at the address step and
everything chosen so far is kept.

| Office | Path |
|---|---|
| App bookings: new ones to assign a crew to (one tap), upcoming ones | `/sales/app` (also a banner on Today and the admin dashboard) |
| Capacity: per unit, jobs per 2-hour slot, a 14-day grid (booked / places) editable per day, which supervisors are in the unit | `/sales/app/capacity` |
| Prices: every service's price, minimums, start date, shown or hidden; booking settings (support phone, Google review link, lead time, days ahead, referral amounts, who app bookings are filed under) | `/sales/app/prices` |
| Offers: offer codes (₹ or % off, minimum order, uses, last day, first booking only), on/off | `/sales/app/offers` |

Supervisors: a job paid online shows **Paid online, do not take any money**;
they only tick who worked. Everything else about the job is unchanged.

## Rules (in the database, migration `20261204000100_customer_booking.sql`)

- **Prices** live in `app_services.pricing` and are worked out by `app_quote()`; the
  screen's live price is a preview. Tanks are priced per started 1,000 L
  (₹799 for up to 1,000 L, ₹1,598 for 1,500 L): an assumption the office can change.
- **Units and slots:** Unit 1 takes tanks; Unit 2 takes the 7 new services and
  any tank Unit 1 has no room for. Slots are in `booking.slots` (8–10, 10–12,
  12–2, 2–4, 4–6). A slot is free when some unit that does the service has fewer
  jobs in it than its capacity (`units.slot_capacity`, overridden per day in
  `unit_capacity`). Office jobs count once their supervisor is in a unit.
  Booking takes a lock per day so two customers cannot take the last place.
- The 7 new services take bookings from **15 Dec 2026** (`bookable_from`).
- **Lead time** 3 hours, **14 days** ahead, within **45 km** of the city centre.
- **Codes:** one box takes an offer code or a friend's referral code. A
  referral gives the new customer ₹100 off the first booking; when that job is
  completed the referrer gets a single-use ₹100 code (`RW-…`, 90 days).
- **Online payment** is marked paid only by the server after the gateway's
  signature checks out (`app_mark_booking_paid`, service role only). When the
  supervisor closes a paid job, the payment goes into Operations as verified UPI
  (`proof_kind = gateway`) and salaries are worked out as usual. A paid-online
  job cannot have money collected again (trigger `payments_guard_prepaid`).
- Customers read only their own bookings, addresses and reward codes; photos
  are shown through one-hour signed links after the job is completed. Customers
  have no staff role, so every staff table stays closed to them.

## Setting up for launch

1. **SMS for sign-in.** Supabase phone sign-in is off on this project and no SMS
   provider is chosen, so the app sends its own codes: set `OTP_PROVIDER`
   (`msg91` with a DLT-approved template that has an `otp` variable, or
   `twilio`). Without it, sign-in on the live site says "SMS sign-in is not set
   up yet".
2. **Payment gateway.** Set `PAYMENT_GATEWAY=razorpay` and the three Razorpay
   keys, and point the Razorpay webhook (`payment.captured`) at
   `https://<domain>/api/book/pay/webhook/razorpay`. Until then "Pay now" is
   hidden and customers pay after the service. Another gateway (Cashfree,
   PhonePe) is one more object in `src/lib/book/gateway.ts`.
3. **Office settings** under App → Prices: support phone, Google review link.
   Put each supervisor in a unit under App → Capacity.
4. **Domain.** Point the customer domain at the same server and set
   `CUSTOMER_HOST`.
5. **Play Store.** Package the PWA as a Trusted Web Activity (Bubblewrap or
   PWABuilder) with start URL `https://<customer domain>/book` and the
   manifest above. Set `ANDROID_PACKAGE_NAME` and `ANDROID_CERT_SHA256` (Play
   Console → App signing) so `/.well-known/assetlinks.json` vouches for the app.
   For store review, give Google a test number in `OTP_TEST_NUMBERS`.

## Testing

`e2e/booking.spec.ts` runs the whole chain on the real database: office adds an
offer code and the review link; a customer signs in by OTP (a wrong code first),
books a 1,500 L tank and pays through the test gateway, books a bathroom with
the code to pay after; the office sees both as new jobs and assigns Ravi; Ravi
checks in and does both jobs with photos and approvals; the paid one needs no
money, the other is paid in cash; the customer sees Done, the crew and the
photos, rates 5 stars and gets the Google link; another visitor cannot open the
booking. `playwright.config.ts` gives the test server the fake gateway and a
fixed-code test number.

```bash
npx next build && npx playwright test e2e/booking.spec.ts
```

For trying it by hand, the `cleanify-book-dev` launch configuration starts the
dev server on port 3005 with the test gateway; sign-in codes appear in the
server log.

## Not in v1

Cancelling or rescheduling from the app (customers call), refunds, push or
WhatsApp messages to customers, address search by name (the pin is placed on
the map or by "Use my location").
