import { expect, test, type Browser, type Page } from "@playwright/test";
import { db, go, istToday, pageAs, takePhoto } from "./helpers";

/**
 * The customer app, booking to payment, against the real database:
 *
 *   customer  signs in with phone + OTP, books a water tank and pays online
 *             (fake gateway), books a bathroom with an offer code to pay after
 *   office    sets the Google review link, adds the offer code, sees both
 *             bookings as new jobs and assigns Ravi
 *   ravi      checks in, does both jobs with before/after photos; the paid
 *             one needs no money, the other is paid in cash
 *   customer  sees Done, the crew, before/after photos; rates; Google link
 *
 * Bookings are made by the test customer "E2E Customer (automated test)" and
 * the jobs moved to today so Ravi can work them; they are cancelled at the end
 * only if the test fails half way. Needs PAYMENT_GATEWAY=test and a fixed OTP
 * number, which playwright.config.ts sets for the test server.
 */
const PHONE = process.env.E2E_CUSTOMER_PHONE!;
const OTP = process.env.E2E_CUSTOMER_OTP!;
const NAME = "E2E Customer (automated test)";
const CODE = `E2E${Date.now() % 100000}`;
const DEPOT = {
  latitude: Number(process.env.SEED_DEPOT_LAT ?? 17.4401),
  longitude: Number(process.env.SEED_DEPOT_LNG ?? 78.3489),
  accuracy: 10,
};
const SITE = { latitude: 17.4401, longitude: 78.3489, accuracy: 10 };

test.describe.configure({ mode: "serial", timeout: 12 * 60_000 });

async function resetRaviToday() {
  const where = `supervisor_id = (select id from auth.users where email = 'ravi@cleanify.internal') and roster_date = $1`;
  await db(`update photos set replaced_at = now() where replaced_at is null and roster_id in (select id from day_rosters where ${where})`, [istToday()]);
  await db(
    `update day_rosters set submitted_at = null, client_reported_at = null, checkin_status = null,
            approval_status = 'PENDING', approved_by = null, approved_at = null, rejection_reason = null,
            flags = '{}', risk_score = 0, location = null, accuracy_m = null, distance_from_expected_m = null,
            start_odometer_km = null, end_odometer_km = null, checked_out_at = null,
            checkout_location = null, checkout_accuracy_m = null
      where ${where}`,
    [istToday()],
  );
}

async function expectDb(sql: string, params: unknown[], value: unknown) {
  await expect.poll(async () => Object.values((await db(sql, params))[0] ?? {})[0], { timeout: 20_000 }).toBe(value);
}

async function customerPage(browser: Browser) {
  const ctx = await browser.newContext({ geolocation: SITE });
  return ctx.newPage();
}

/** After a correct code: a first sign-in asks for the name, a later one goes straight on. */
async function finishSignIn(page: Page) {
  const nameBox = page.getByLabel("Your name");
  await expect(nameBox.or(page.getByText("Your booking")).or(page.getByLabel("House, building and street")).or(page.getByRole("radio", { name: /A new address/ })).first()).toBeVisible({ timeout: 30_000 });
  if (await nameBox.isVisible()) {
    await nameBox.fill(NAME);
    await page.getByRole("button", { name: "Continue" }).click();
  }
}

/** From a service page to the review step: first free slot, the map's pin, a typed address. */
async function bookUpToReview(page: Page, serviceTitle: RegExp, signIn: boolean) {
  await go(page, "/book");
  await page.getByRole("link", { name: serviceTitle }).click();
  await page.getByRole("button", { name: /Choose a slot/ }).click();
  await page.getByRole("radiogroup", { name: "Time slot" }).getByRole("radio").first().click();
  await page.getByRole("button", { name: /^Continue · / }).click();

  if (signIn) {
    await page.getByLabel("Mobile number").fill(PHONE.slice(3));
    await page.getByRole("button", { name: "Send code" }).click();
    await page.getByLabel("6-digit code").fill(OTP);
    await page.getByRole("button", { name: "Continue" }).click();
    await finishSignIn(page);
  }

  await page.waitForURL(/\/book\/s\//, { timeout: 30_000 });
  const newAddress = page.getByRole("radio", { name: /A new address/ });
  if (await newAddress.isVisible({ timeout: 3_000 }).catch(() => false)) {
    // A saved address from an earlier run is fine to reuse.
  } else {
    await page.getByLabel("House, building and street").fill("Flat 12, E2E Residency, Gachibowli");
    await page.getByLabel("Address name").fill("E2E");
  }
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(page.getByText("Your booking")).toBeVisible();
}

test("customer books in the app; office assigns; crew works it; customer sees it done", async ({ browser }) => {
  // Earlier runs count against the test number's OTP limit (5 an hour).
  await db(`delete from customer_otps where phone = $1`, [PHONE]);
  // Jobs left open by an earlier failed run would hold slots and stand ahead
  // of today's jobs in Ravi's queue.
  await db(
    `update jobs set status = 'CANCELLED', internal_notes = internal_notes || ' · automated test'
      where status not in ('COMPLETED', 'CANCELLED')
        and id in (select b.job_id from bookings b join customers c on c.id = b.customer_id where c.phone = $1)`,
    [PHONE],
  );
  const customer = await customerPage(browser);
  const priya = await pageAs(browser, "priya");
  let tankBooking = "";
  let bathBooking = "";

  await test.step("office sets the Google review link and adds an offer code", async () => {
    await go(priya, "/sales/app/prices");
    await priya.getByLabel("Google review link").fill("https://g.page/r/cleanify-e2e/review");
    await priya.getByRole("button", { name: "Save settings" }).click();
    await expect(priya.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();

    await go(priya, "/sales/app/offers");
    await priya.getByLabel("Code").fill(CODE);
    await priya.getByRole("textbox", { name: "₹ off", exact: true }).fill("100");
    await priya.getByRole("button", { name: "Add code" }).click();
    await expect(priya.getByText(CODE)).toBeVisible();
  });

  await test.step("customer signs in by OTP, books a 1,500 L tank and pays online", async () => {
    await go(customer, "/book");
    await customer.getByRole("link", { name: /Water tank/ }).click();
    await customer.getByRole("button", { name: "1,500 L" }).click();
    await expect(customer.getByRole("button", { name: "Choose a slot · ₹1,598" })).toBeVisible();
    // Sign-in happens when the address is needed; the choices survive it.
    await customer.getByRole("button", { name: /Choose a slot/ }).click();
    await customer.getByRole("radiogroup", { name: "Time slot" }).getByRole("radio").first().click();
    await customer.getByRole("button", { name: /^Continue · / }).click();
    await customer.getByLabel("Mobile number").fill(PHONE.slice(3));
    await customer.getByRole("button", { name: "Send code" }).click();
    await customer.getByLabel("6-digit code").fill("000000");
    await customer.getByRole("button", { name: "Continue" }).click();
    await expect(customer.getByText(/That code is not right/)).toBeVisible();
    await customer.getByLabel("6-digit code").fill(OTP);
    await customer.getByRole("button", { name: "Continue" }).click();
    await finishSignIn(customer);
    await customer.waitForURL(/step=address/, { timeout: 30_000 });
    const typed = customer.getByLabel("House, building and street");
    if (await typed.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await typed.fill("Flat 12, E2E Residency, Gachibowli");
    }
    await customer.getByRole("button", { name: "Continue to payment" }).click();
    await expect(customer.getByText("₹1,598").first()).toBeVisible();

    await customer.getByRole("radio", { name: /Pay now/ }).click();
    await customer.getByRole("button", { name: "Book and pay ₹1,598" }).click();
    await customer.waitForURL(/\/book\/pay\/test/);
    await customer.getByRole("button", { name: "Payment succeeds" }).click();
    await expect(customer.getByText("Booking confirmed")).toBeVisible({ timeout: 30_000 });
    await expect(customer.getByText("Paid online")).toBeVisible();
    tankBooking = customer.url().match(/bookings\/([0-9a-f-]{36})/)![1];
  });

  await test.step("customer books a bathroom with the offer code, to pay after", async () => {
    await bookUpToReview(customer, /Bathroom/, false);
    await customer.getByLabel("Offer or referral code").fill("NOTACODE");
    await customer.getByRole("button", { name: "Apply" }).click();
    await expect(customer.getByText("This code is not valid")).toBeVisible();
    await customer.getByLabel("Offer or referral code").fill(CODE);
    await customer.getByRole("button", { name: "Apply" }).click();
    await expect(customer.getByText(`Discount (${CODE})`)).toBeVisible();
    await customer.getByRole("radio", { name: /Pay after the service/ }).click();
    await customer.getByRole("button", { name: "Confirm booking · ₹499" }).click();
    await expect(customer.getByText("Booking confirmed")).toBeVisible({ timeout: 30_000 });
    bathBooking = customer.url().match(/bookings\/([0-9a-f-]{36})/)![1];
  });

  const jobs = await db<{ id: string; booking_number: string; service_key: string; total: string }>(
    `select b.job_id as id, b.booking_number, b.service_key, b.total from bookings b where b.id in ($1, $2) order by b.created_at`,
    [tankBooking, bathBooking],
  );
  expect(jobs.map((j) => Number(j.total))).toEqual([1598, 499]);

  await test.step("both appear in Cleanify Operations as new jobs; office assigns Ravi", async () => {
    await go(priya, "/sales");
    await expect(priya.getByText(/New app bookings to assign/)).toBeVisible();
    await go(priya, "/sales/app");
    for (const j of jobs) {
      const row = priya.getByRole("listitem").filter({ hasText: j.booking_number });
      await expect(row).toBeVisible();
      await row.getByLabel("Supervisor").selectOption({ label: "Ravi (Supervisor)" });
      await row.getByRole("button", { name: "Assign" }).click();
      await expectDb(`select status::text from jobs where id = $1`, [j.id], "ASSIGNED");
    }
    await go(customer, `/book/bookings/${tankBooking}`);
    await expect(customer.getByText("Crew assigned").first()).toBeVisible();
    await expect(customer.getByText("Ravi (Supervisor)")).toBeVisible();
  });

  // The crew can only work today's jobs, so the test brings them to today.
  await db(`update jobs set scheduled_start = (( (now() at time zone 'Asia/Kolkata')::date + time '06:00' + interval '1 minute' * x.n) at time zone 'Asia/Kolkata')
              from (select $1::uuid as id, 1 as n union all select $2::uuid, 2) x where jobs.id = x.id`, [jobs[0].id, jobs[1].id]);

  // The scheduler builds Ravi's day from its queue about once a minute; run it now.
  await db(`select public.drain_recompute_queue(50)`);
  await expect
    .poll(async () => (await db(`select count(*)::int n from day_rosters where supervisor_id = (select id from auth.users where email = 'ravi@cleanify.internal') and roster_date = $1`, [istToday()]))[0].n, { timeout: 90_000 })
    .toBe(1);
  await resetRaviToday();
  const ravi = await pageAs(browser, "ravi", { geolocation: DEPOT });

  await test.step("Ravi checks in and the office approves", async () => {
    await go(ravi, "/s/checkin");
    await ravi.getByRole("listitem").filter({ hasText: "Selfie" }).getByRole("button", { name: "Take photo" }).click();
    await takePhoto(ravi);
    await ravi.getByRole("listitem").filter({ hasText: "Scooter km reading" }).getByRole("button", { name: "Take photo" }).click();
    await takePhoto(ravi);
    await ravi.getByPlaceholder("e.g. 12450").fill("20100");
    await ravi.getByRole("button", { name: "Check in", exact: true }).click();
    await expect(ravi.getByText("Photos sent for approval")).toBeVisible({ timeout: 30_000 });

    await go(priya, "/sales/approvals");
    const card = priya.locator("section").filter({ hasText: "Ravi" }).filter({ has: priya.getByRole("button", { name: "Approve", exact: true }) });
    await card.getByRole("button", { name: "Approve", exact: true }).click();
    await expectDb(
      `select approval_status::text from day_rosters where supervisor_id = (select id from auth.users where email = 'ravi@cleanify.internal') and roster_date = $1`,
      [istToday()],
      "APPROVED",
    );
  });

  for (const [i, j] of jobs.entries()) {
    await test.step(`Ravi does ${j.service_key} (${j.booking_number})`, async () => {
      await ravi.context().setGeolocation(SITE);
      await go(ravi, `/s/jobs/${j.id}`);
      await ravi.getByRole("button", { name: "I've reached the site" }).click();
      await ravi.waitForLoadState("networkidle");
      await ravi.getByRole("button", { name: "Photo", exact: true }).first().click();
      await takePhoto(ravi);
      await ravi.getByRole("button", { name: "Send for approval" }).click();
      await expect(ravi.getByText("Before photos sent")).toBeVisible();

      await go(priya, "/sales/approvals");
      await priya.locator("section").filter({ hasText: NAME }).getByRole("button", { name: "Approve, start cleaning" }).click();
      await expectDb(`select before_review::text from jobs where id = $1`, [j.id], "APPROVED");

      await ravi.reload();
      await ravi.getByRole("button", { name: "Start cleaning" }).click();
      await ravi.waitForLoadState("networkidle");
      await ravi.getByRole("button", { name: "Photo", exact: true }).first().click();
      await takePhoto(ravi);
      await ravi.getByRole("button", { name: "Send for approval" }).click();
      await expect(ravi.getByText("After photos sent for approval")).toBeVisible();

      await go(priya, "/sales/approvals");
      await priya.locator("section").filter({ hasText: NAME }).getByRole("button", { name: "Approve and close job" }).click();
      await expectDb(`select status::text from jobs where id = $1`, [j.id], "COMPLETED");

      await go(ravi, `/s/jobs/${j.id}`);
      if (i === 0) {
        // Paid online: nothing to collect, only who worked.
        await expect(ravi.getByText(/paid ₹1,598 in the app/)).toBeVisible();
        await ravi.getByText("I worked alone").click();
        await ravi.getByRole("button", { name: "Confirm: paid online" }).click();
      } else {
        await ravi.getByRole("button", { name: "Cash", exact: true }).click();
        await ravi.getByText("I worked alone").click();
        await ravi.getByRole("button", { name: "Mark ₹499 received" }).click();
      }
      await expect
        .poll(async () => (await db(`select count(*)::int n from payments where job_id = $1 and voided_at is null`, [j.id]))[0].n)
        .toBe(1);
    });
  }

  await test.step("the money is right in Operations", async () => {
    const [upi] = await db<{ mode: string; amount: string; proof_kind: string; verified: boolean }>(
      `select mode::text, amount, proof_kind, verified_at is not null verified from payments where job_id = $1 and voided_at is null`,
      [jobs[0].id],
    );
    expect(upi).toMatchObject({ mode: "upi", proof_kind: "gateway", verified: true });
    expect(Number(upi.amount)).toBe(1598);
    const [cash] = await db<{ mode: string; amount: string }>(
      `select mode::text, amount from payments where job_id = $1 and voided_at is null`,
      [jobs[1].id],
    );
    expect(cash.mode).toBe("cash");
    expect(Number(cash.amount)).toBe(499);
  });

  await test.step("customer sees Done, the crew, before/after photos, rates, and gets the Google link", async () => {
    await go(customer, `/book/bookings/${tankBooking}`);
    await expect(customer.getByText("Done", { exact: true }).first()).toBeVisible();
    await expect(customer.getByRole("img", { name: /Before/ }).first()).toBeVisible();
    await expect(customer.getByRole("img", { name: /After/ }).first()).toBeVisible();
    await customer.getByRole("radio", { name: "5 stars" }).click();
    await customer.getByRole("button", { name: "Send rating" }).click();
    await expect(customer.getByRole("link", { name: "Review us on Google" })).toHaveAttribute("href", /g\.page/);
    await expectDb(`select rating from bookings where id = $1`, [tankBooking], 5);

    await go(customer, "/book/bookings");
    await expect(customer.getByText("Paid to crew")).toBeVisible();
  });

  await test.step("a second account cannot see this customer's booking", async () => {
    const stranger = await customerPage(browser);
    await go(stranger, `/book/bookings/${tankBooking}`);
    await expect(stranger).toHaveURL(/\/book\/login/);
    await stranger.context().close();
  });

  // The database is shared with the live site: take the test money back out of
  // this week's figures (kept on record as voided, like any cancelled payment).
  const ids = jobs.map((j) => j.id);
  await db(`update payments set voided_at = now(), void_reason = 'automated test' where job_id = any($1::uuid[]) and voided_at is null`, [ids]);
  await db(`update job_earnings set voided_at = now() where job_id = any($1::uuid[]) and voided_at is null`, [ids]);
  await db(`update jobs set internal_notes = internal_notes || ' · automated test' where id = any($1::uuid[])`, [ids]);
  await db(`update app_settings set value = '""' where key = 'booking.google_review_url'`);
  await db(`update offers set is_active = false where code = $1`, [CODE]);
  for (const p of [customer, priya, ravi]) await p.context().close();
});
