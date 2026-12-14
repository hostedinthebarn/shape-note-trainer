// Browser checks (SW-147). Real Chrome, one worker: the default four workers took the Worker
// container past its process limit (GEN-240). Not part of `npm test` or CI yet; run `npm run test:e2e`.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  reporter: [["list"]],
  // Screenshots and traces stay out of the repo (see .gitignore); set SNT_E2E_OUT to put them elsewhere.
  outputDir: process.env.SNT_E2E_OUT ?? "test-results",
  use: { channel: "chrome", baseURL: "http://127.0.0.1:8000" },
  webServer: {
    // Serves the built public/ folder (the dev server is the one dev/serve.mjs, port 8000).
    command: "node --no-warnings build.mjs && node dev/serve.mjs",
    url: "http://127.0.0.1:8000/practice/",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
