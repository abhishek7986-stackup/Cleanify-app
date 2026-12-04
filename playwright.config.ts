import { createHash } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against the production build (`next build` first).
 *
 * They run against the Supabase project in .env.local and use the three
 * seeded test accounts. Anything they book is marked "automated test".
 * Chromium's fake camera stands in for the phone camera.
 */
process.loadEnvFile(".env.local");

// Customer booking app (e2e/booking.spec.ts): a fixed-code test number and
// the fake payment gateway, for the test server only. The code is derived
// from a local secret so it is the same in the runner and the server and is
// never written down anywhere.
const E2E_PHONE = "+919000000102";
const E2E_OTP = String(
  parseInt(createHash("sha256").update(`e2e-otp:${process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""}`).digest("hex").slice(0, 8), 16) % 1_000_000,
).padStart(6, "0");
process.env.E2E_CUSTOMER_PHONE = E2E_PHONE;
process.env.E2E_CUSTOMER_OTP = E2E_OTP;
process.env.OTP_TEST_NUMBERS = `${E2E_PHONE}:${E2E_OTP}`;
process.env.PAYMENT_GATEWAY = "test";
process.env.PAYMENT_TEST_MODE_ALLOWED = "1";

const PORT = 3100;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "e2e-report" }], ["json", { outputFile: "e2e-report/results.json" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices["iPhone 13"],
    // iPhone viewport and touch, but Chromium: WebKit has no fake camera.
    browserName: "chromium",
    defaultBrowserType: "chromium",
    permissions: ["camera", "geolocation"],
    geolocation: { latitude: 17.4401, longitude: 78.3489, accuracy: 10 },
    launchOptions: {
      args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
    },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
